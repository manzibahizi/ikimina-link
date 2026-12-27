// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title IkiminaLink - transparent savings & loan ledger for an Ikimina group
/// @notice Amounts are recorded in RWF (whole francs). No personal data is stored
///         on-chain: only a hash of each member's off-chain profile.
contract IkiminaLink {
    enum Role { None, Member, Treasurer, Chairperson, Secretary, Auditor }
    enum LoanStatus { Requested, Approved, Rejected, Disbursed, Repaid }

    struct MemberInfo { Role role; bool active; bytes32 profileHash; uint256 totalSaved; }
    struct Contribution { address member; uint256 amount; uint256 cycle; uint256 timestamp; bool confirmed; }
    struct Loan {
        address borrower; uint256 principal; uint256 totalDue; uint256 repaid;
        uint16 months; LoanStatus status; address approver; uint256 requestedAt;
        uint256 dueAt; uint256 lastLateFeeAt;
    }
    struct Penalty { address member; uint256 amount; string reason; bool paid; uint256 timestamp; }
    struct Payout { address beneficiary; uint256 amount; bool approved; bool paid; }

    string public groupName;
    uint256 public contributionAmount;   // fixed share per cycle (RWF)
    uint16  public interestBps;          // flat interest, basis points (500 = 5%)
    uint8   public maxLoanMultiple;      // loan <= multiple * member savings
    uint16  public lateFeeBps;           // fee on principal for each 30 days a loan is overdue (200 = 2%)

    uint256 public totalContributions;
    uint256 public totalDisbursed;
    uint256 public totalRepaid;
    uint256 public totalInterestDue;
    uint256 public totalPenaltiesPaid;
    uint256 public totalLateFees;
    uint256 public totalPayouts;         // rotating-savings payouts already paid

    mapping(address => MemberInfo) public members;
    address[] public memberList;
    Contribution[] public contributions;
    Loan[] public loans;
    Penalty[] public penalties;
    address[] public payoutOrder;                       // rotation order (ikimina "gusaranganya")
    mapping(uint256 => Payout) public payouts;          // cycle => payout
    mapping(uint256 => uint256) public cycleTotal;      // cycle => contributions recorded
    uint256 public payoutsPaidCount;

    event MemberRegistered(address indexed member, Role role, bytes32 profileHash);
    event RoleChanged(address indexed member, Role role);
    event MemberDeactivated(address indexed member);
    event ContributionRecorded(uint256 indexed id, address indexed member, uint256 amount, uint256 cycle);
    event ContributionConfirmed(uint256 indexed id, address indexed member);
    event LoanRequested(uint256 indexed id, address indexed borrower, uint256 amount, uint16 months);
    event LoanApproved(uint256 indexed id, address indexed approver);
    event LoanRejected(uint256 indexed id, address indexed approver, string reason);
    event LoanDisbursed(uint256 indexed id, uint256 amount, uint256 dueAt);
    event LateFeeApplied(uint256 indexed id, uint256 fee, uint256 newTotalDue);
    event PenaltyCharged(uint256 indexed id, address indexed member, uint256 amount, string reason);
    event PenaltyPaid(uint256 indexed id, address indexed member, uint256 amount);
    event PayoutOrderSet(address[] order);
    event PayoutApproved(uint256 indexed cycle, address indexed beneficiary, uint256 amount);
    event PayoutRecorded(uint256 indexed cycle, address indexed beneficiary, uint256 amount);
    event RepaymentRecorded(uint256 indexed loanId, uint256 amount, uint256 remaining);
    event LoanRepaid(uint256 indexed id);
    event MeetingRecorded(uint256 indexed id, bytes32 minutesHash, string title);
    event AuditFlag(address indexed auditor, string kind, uint256 refId, bool ok, string note);

    uint256 public meetingCount;

    modifier onlyRole(Role r) {
        require(members[msg.sender].active && members[msg.sender].role == r, "Role not permitted");
        _;
    }
    modifier activeMember(address a) { require(members[a].active, "Not an active member"); _; }

    constructor(string memory _name, uint256 _contribution, uint16 _interestBps, uint8 _multiple, uint16 _lateFeeBps) {
        groupName = _name; contributionAmount = _contribution;
        interestBps = _interestBps; maxLoanMultiple = _multiple; lateFeeBps = _lateFeeBps;
        members[msg.sender] = MemberInfo(Role.Chairperson, true, bytes32(0), 0);
        memberList.push(msg.sender);
        emit MemberRegistered(msg.sender, Role.Chairperson, bytes32(0));
    }

    // ---------------- membership ----------------
    function registerMember(address who, Role role, bytes32 profileHash) external {
        Role caller = members[msg.sender].role;
        require(members[msg.sender].active && (caller == Role.Secretary || caller == Role.Chairperson), "Only secretary/chair");
        require(role != Role.None && role != Role.Chairperson, "Invalid role");
        require(role == Role.Member || caller == Role.Chairperson, "Only chair assigns officer roles");
        require(!members[who].active, "Already registered");
        members[who] = MemberInfo(role, true, profileHash, members[who].totalSaved);
        memberList.push(who);
        emit MemberRegistered(who, role, profileHash);
    }

    function updateProfileHash(address who, bytes32 h) external activeMember(who) {
        Role c = members[msg.sender].role;
        require(c == Role.Secretary || c == Role.Chairperson, "Only secretary/chair");
        members[who].profileHash = h;
        emit MemberRegistered(who, members[who].role, h);
    }

    function deactivateMember(address who) external onlyRole(Role.Chairperson) activeMember(who) {
        require(who != msg.sender, "Chair cannot remove self");
        members[who].active = false;
        emit MemberDeactivated(who);
    }

    // ---------------- contributions ----------------
    function recordContribution(address who, uint256 amount, uint256 cycle)
        external onlyRole(Role.Treasurer) activeMember(who) returns (uint256 id)
    {
        require(amount > 0, "Amount required");
        contributions.push(Contribution(who, amount, cycle, block.timestamp, false));
        id = contributions.length - 1;
        members[who].totalSaved += amount;
        totalContributions += amount;
        cycleTotal[cycle] += amount;
        emit ContributionRecorded(id, who, amount, cycle);
    }

    /// @notice Member acknowledges the treasurer's entry - removes "he said / she said".
    function confirmContribution(uint256 id) external {
        Contribution storage c = contributions[id];
        require(c.member == msg.sender, "Not your contribution");
        require(!c.confirmed, "Already confirmed");
        c.confirmed = true;
        emit ContributionConfirmed(id, msg.sender);
    }

    // ---------------- loans ----------------
    function poolBalance() public view returns (uint256) {
        return totalContributions + totalRepaid + totalPenaltiesPaid - totalDisbursed - totalPayouts;
    }

    function requestLoan(uint256 amount, uint16 months) external activeMember(msg.sender) returns (uint256 id) {
        require(amount > 0 && months > 0 && months <= 24, "Bad amount or term");
        require(amount <= members[msg.sender].totalSaved * maxLoanMultiple, "Above savings limit");
        for (uint256 i = 0; i < loans.length; i++) {
            if (loans[i].borrower == msg.sender &&
               (loans[i].status == LoanStatus.Requested || loans[i].status == LoanStatus.Approved || loans[i].status == LoanStatus.Disbursed))
                revert("Existing open loan");
        }
        uint256 due = amount + (amount * interestBps) / 10000;
        id = loans.length;
        Loan storage n = loans.push();
        n.borrower = msg.sender; n.principal = amount; n.totalDue = due; n.months = months;
        n.status = LoanStatus.Requested; n.requestedAt = block.timestamp;
        emit LoanRequested(id, msg.sender, amount, months);
    }

    function approveLoan(uint256 id) external onlyRole(Role.Chairperson) {
        Loan storage l = loans[id];
        require(l.status == LoanStatus.Requested, "Not pending");
        require(l.borrower != msg.sender, "Cannot approve own loan");
        require(l.principal <= poolBalance(), "Insufficient group funds");
        l.status = LoanStatus.Approved; l.approver = msg.sender;
        emit LoanApproved(id, msg.sender);
    }

    function rejectLoan(uint256 id, string calldata reason) external onlyRole(Role.Chairperson) {
        Loan storage l = loans[id];
        require(l.status == LoanStatus.Requested, "Not pending");
        l.status = LoanStatus.Rejected;
        emit LoanRejected(id, msg.sender, reason);
    }

    function disburseLoan(uint256 id) external onlyRole(Role.Treasurer) {
        Loan storage l = loans[id];
        require(l.status == LoanStatus.Approved, "Not approved");
        require(l.principal <= poolBalance(), "Insufficient group funds");
        l.status = LoanStatus.Disbursed;
        l.dueAt = block.timestamp + uint256(l.months) * 30 days;
        totalDisbursed += l.principal;
        totalInterestDue += l.totalDue - l.principal;
        emit LoanDisbursed(id, l.principal, l.dueAt);
    }

    function recordRepayment(uint256 id, uint256 amount) external onlyRole(Role.Treasurer) {
        Loan storage l = loans[id];
        require(l.status == LoanStatus.Disbursed, "Loan not active");
        require(amount > 0 && l.repaid + amount <= l.totalDue, "Exceeds amount due");
        l.repaid += amount;
        totalRepaid += amount;
        emit RepaymentRecorded(id, amount, l.totalDue - l.repaid);
        if (l.repaid == l.totalDue) { l.status = LoanStatus.Repaid; emit LoanRepaid(id); }
    }

    /// @notice Chairperson adds a late fee once the loan is overdue, then at most once per 30 days.
    function applyLateFee(uint256 id) external onlyRole(Role.Chairperson) {
        Loan storage l = loans[id];
        require(l.status == LoanStatus.Disbursed, "Loan not active");
        require(block.timestamp > l.dueAt, "Loan not overdue yet");
        require(l.lastLateFeeAt == 0 || block.timestamp >= l.lastLateFeeAt + 30 days, "Late fee already applied this period");
        uint256 fee = (l.principal * lateFeeBps) / 10000;
        require(fee > 0, "No late fee configured");
        l.totalDue += fee; l.lastLateFeeAt = block.timestamp; totalLateFees += fee;
        emit LateFeeApplied(id, fee, l.totalDue);
    }

    // ---------------- penalties ----------------
    function chargePenalty(address who, uint256 amount, string calldata reason)
        external onlyRole(Role.Chairperson) activeMember(who) returns (uint256 id)
    {
        require(amount > 0, "Amount required");
        penalties.push(Penalty(who, amount, reason, false, block.timestamp));
        id = penalties.length - 1;
        emit PenaltyCharged(id, who, amount, reason);
    }

    function recordPenaltyPayment(uint256 id) external onlyRole(Role.Treasurer) {
        Penalty storage p = penalties[id];
        require(!p.paid, "Already paid");
        p.paid = true; totalPenaltiesPaid += p.amount;
        emit PenaltyPaid(id, p.member, p.amount);
    }

    // ---------------- rotating payouts (gusaranganya) ----------------
    function setPayoutOrder(address[] calldata order) external onlyRole(Role.Chairperson) {
        require(payoutsPaidCount == 0, "Rotation already started");
        require(order.length > 0 && order.length <= 100, "Bad order size");
        for (uint256 i = 0; i < order.length; i++) {
            require(members[order[i]].active, "Not an active member");
            for (uint256 j = 0; j < i; j++) require(order[j] != order[i], "Duplicate member");
        }
        payoutOrder = order;
        emit PayoutOrderSet(order);
    }

    function beneficiaryOf(uint256 cycle) public view returns (address) {
        require(payoutOrder.length > 0 && cycle >= 1, "No rotation order");
        return payoutOrder[(cycle - 1) % payoutOrder.length];
    }

    function approvePayout(uint256 cycle) external onlyRole(Role.Chairperson) {
        address b = beneficiaryOf(cycle);
        require(b != msg.sender, "Cannot approve own payout");
        require(!payouts[cycle].approved, "Already approved");
        require(cycleTotal[cycle] > 0, "No contributions in this cycle");
        payouts[cycle] = Payout(b, cycleTotal[cycle], true, false);
        emit PayoutApproved(cycle, b, cycleTotal[cycle]);
    }

    function recordPayout(uint256 cycle) external onlyRole(Role.Treasurer) {
        Payout storage p = payouts[cycle];
        require(p.approved && !p.paid, "Not approved or already paid");
        require(p.amount <= poolBalance(), "Insufficient group funds");
        p.paid = true; totalPayouts += p.amount; payoutsPaidCount++;
        emit PayoutRecorded(cycle, p.beneficiary, p.amount);
    }

    // ---------------- secretary & auditor ----------------
    function recordMeeting(bytes32 minutesHash, string calldata title) external onlyRole(Role.Secretary) {
        emit MeetingRecorded(meetingCount++, minutesHash, title);
    }

    function auditRecord(string calldata kind, uint256 refId, bool ok, string calldata note) external onlyRole(Role.Auditor) {
        emit AuditFlag(msg.sender, kind, refId, ok, note);
    }

    // ---------------- views ----------------
    function memberCount() external view returns (uint256) { return memberList.length; }
    function contributionCount() external view returns (uint256) { return contributions.length; }
    function loanCount() external view returns (uint256) { return loans.length; }
    function penaltyCount() external view returns (uint256) { return penalties.length; }
    function getPayoutOrder() external view returns (address[] memory) { return payoutOrder; }
}
