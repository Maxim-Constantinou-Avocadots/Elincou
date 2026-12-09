# Elincou website

Track all website edits in GitHub. The repository is [Maxim-Constantinou-Avocadots/Elincou](https://github.com/Maxim-Constantinou-Avocadots/Elincou), with `main` as the default branch. The current website is hosted on ChatGPT Sites. The managed Sites checkout and GitHub use separate commit histories.

## Website edits

1. Check GitHub `main` and the managed Sites source before editing. Account for changes in either location and preserve unrelated work.
2. Commit every completed website edit to the Elincou GitHub repository. Use a pull request if the user requests one or the branch requires one. For a direct update, check the current branch head before updating it and use a fast-forward.
3. For changes published on Sites, use the same source files and verify that the published source and GitHub have matching Git tree hashes. The commit SHAs can differ.
4. Report the GitHub commit or pull request and the publication status. A Sites deployment alone does not complete the GitHub update.

## Wix production releases

GitHub Actions releases the frontend to Elincou Remake on Wix on pushes to `main`.
Edit the frontend files in `dist/`. Run `python3 scripts/build-wix-server.py`
from the repository root to prepare the HTML and assets. In `hosting/`, run
`npm ci`, `npm exec -- wix env pull` and `npm exec -- wix build`.
Use `npm exec -- wix preview` to test a release before publishing when needed.

The server returns the Elincou page from `dist/404.html` with HTTP 404 for
missing URLs. Wix reserves the literal `/404.html` path at its edge. Test an
unused URL to verify the server response.

GitHub Actions uses the `WIX_API_KEY` repository secret to authenticate the Wix
CLI. Keep deployment credentials in GitHub Actions secrets. Verify the release
under Actions and check the Wix homepage, a deep page and an unused URL afterward.
