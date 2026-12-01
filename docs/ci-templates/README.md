# CI templates waiting for activation

`deploy.yml` and `quality-e2e.yml` are ready but not active: the box's GitHub credential lacks the `workflow` scope, so it cannot add files under `.github/workflows/`.

To activate (owner or any credential with `workflow` scope):
```bash
git mv docs/ci-templates/deploy.yml .github/workflows/deploy.yml
git mv docs/ci-templates/quality-e2e.yml .github/workflows/quality-e2e.yml
git commit -m "ci: activate deploy and quality workflows" && git push
```
Or in the browser: GitHub → Add file → Create new file → `.github/workflows/deploy.yml`, paste the content, commit to master (same for `quality-e2e.yml`).
`deploy.yml` stays a no-op (green, with a notice) until the `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets exist.
