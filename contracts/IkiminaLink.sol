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
    }

    string public groupName;
    uint256 public contributionAmount;   // fixed share per cycle (RWF)
    uint16  public interestBps;          // flat interest, basis points (500 = 5%)
    uint8   public maxLoanMultiple;      // loan <= multiple * member savings

    uint256 public totalContributions;
    uint256 public totalDisbursed;
    uint256 public totalRepaid;
    uint256 public totalInterestDue;

    mapping(address => MemberInfo) public members;
    address[] public memberList;
    Contribution[] public contributions;
    Loan[] public loans;

    event MemberRegistered(address indexed member, Role role, bytes32 profileHash);
    event RoleChanged(address indexed member, Role role);
    event MemberDeactivated(address indexed member);
    event ContributionRecorded(uint256 indexed id, address indexed member, uint256 amount, uint256 cycle);
    event ContributionConfirmed(uint256 indexed id, address indexed member);
    event LoanRequested(uint256 indexed id, address indexed borrower, uint256 amount, uint16 months);
    event LoanApproved(uint256 indexed id, address indexed approver);
    event LoanRejected(uint256 indexed id, address indexed approver, string reason);
    event LoanDisbursed(uint256 indexed id, uint256 amount);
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

    constructor(string memory _name, uint256 _contribution, uint16 _interestBps, uint8 _multiple) {
        groupName = _name; contributionAmount = _contribution;
        interestBps = _interestBps; maxLoanMultiple = _multiple;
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
        return totalContributions + totalRepaid - totalDisbursed;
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
        loans.push(Loan(msg.sender, amount, due, 0, months, LoanStatus.Requested, address(0), block.timestamp));
        id = loans.length - 1;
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
        totalDisbursed += l.principal;
        totalInterestDue += l.totalDue - l.principal;
        emit LoanDisbursed(id, l.principal);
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
}
