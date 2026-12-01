# FinCore change governance

Keep reviewed work on the main branch and use short-lived topic branches. Name commits with an imperative subject such as `Protect concurrent wallet transfers`. Keep schema, application, and verification changes reviewable.

For migrations, review constraints, indexes, lock duration, transaction boundaries, compatibility with the previous application image, and restore from a backup. Preserve applied migration files and add a new file for subsequent changes.

Before release, run the local quality scripts and restore drill. Prepare a versioned release from the reviewed commit after reviewing dependency advisories and evidence. For a hotfix, branch from the affected revision, add a regression test and merge back into main after review. See [recovery](docs/deployment/local.md).

