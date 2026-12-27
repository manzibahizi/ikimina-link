# Publishing this project on GitHub, step by step

The repository already contains a git history of small commits (`git log --oneline --reverse`). Each commit is one meaningful step. Your exam asks for progressive publishing, so push a few commits at a time while you study each step.

## 1. One-time setup
1. On github.com create a **new public repository** named `ikimina-link`. Do **not** add a README, licence or .gitignore (it must be empty).
2. Put your own name on the commits (the history currently has the placeholder "Your Name"):
   ```bash
   git config user.name  "Your Real Name"
   git config user.email "the-email-on-your-github-account"
   git rebase --root --exec "git commit --amend --no-edit --author='Your Real Name <the-email-on-your-github-account>'"
   ```
3. Connect the repository:
   ```bash
   git remote add origin https://github.com/<your-username>/ikimina-link.git
   ```
   GitHub asks for a login when you push: use a Personal Access Token as the password (Settings > Developer settings > Tokens, scope `repo`), or install the GitHub CLI and run `gh auth login`.

## 2. Push step by step
```bash
git log --oneline --reverse          # see the numbered steps
scripts/push-next.sh 3               # push the next 3 commits
scripts/push-next.sh                 # push the next 1 commit
```
Suggested pace: baseline (commits 1-10) on the first day, then one feature group per sitting (contract, database and auth, finance, Mobile Money, reports, dashboard, tests). Read each commit before you push it: `git show --stat <hash>`.

## 3. Keep working in your own commits
The exam may ask you to explain or change the code. Make real commits of your own as you go, for example:
- review and correct the Kinyarwanda texts (`server/public/js/i18n.js`)
- add screenshots to `docs/screenshots/`
- deploy to a test network and record the contract address in the README
- any small change you make during verification

```bash
git add -A && git commit -m "docs: add screenshots of the dashboard"
git push origin main
```

## 4. Before you submit
- Put the repository link in the PDF report.
- Check the repository page shows many commits, the README, and no secrets (`.env`, tokens).
