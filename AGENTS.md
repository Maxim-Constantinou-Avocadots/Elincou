# Elincou website

Track all website edits in GitHub. The repository is [Maxim-Constantinou-Avocadots/Elincou](https://github.com/Maxim-Constantinou-Avocadots/Elincou), with `main` as the default branch. The current website is hosted on ChatGPT Sites. The managed Sites checkout and GitHub use separate commit histories.

## Website edits

1. Check GitHub `main` and the managed Sites source before editing. Account for changes in either location and preserve unrelated work.
2. Commit every completed website edit to the Elincou GitHub repository. Use a pull request if the user requests one or the branch requires one. For a direct update, check the current branch head before updating it and use a fast-forward.
3. For changes published on Sites, use the same source files and verify that the published source and GitHub have matching Git tree hashes. The commit SHAs can differ.
4. Report the GitHub commit or pull request and the publication status. A Sites deployment alone does not complete the GitHub update.

## Wix production releases

GitHub Actions releases the frontend to Elincou Remake on Wix on pushes to `main`.
The Wix build reads `dist/` and writes `.wix-dist/`, converting local page links
to Wix's explicit HTML file paths. Edit the files in `dist/` and run
`python3 scripts/build-wix.py` to validate the Wix build locally.

The release job uses the GitHub Actions repository secret `WIX_API_KEY` to
authenticate the Wix CLI. Keep deployment credentials in GitHub Actions secrets.
Verify the release under Actions and open the Wix homepage and a deep page
after deployment.
