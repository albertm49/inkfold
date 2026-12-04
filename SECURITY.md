# Security

Please report security problems privately through GitHub: open the repository's **Security** tab and choose **Report a vulnerability**. Don't open a public issue for them.

## How Quire Notes protects you

- **Your keys stay on your computer.** AI keys and Google credentials are entered by each person in the app and saved in the app's settings folder on your machine. None are included in the code or sent anywhere except to the service they belong to.
- **Strict content policy.** The window only runs the app's own scripts and only connects to the services it uses (the AI provider you chose, Google Drive, DOI lookup, LanguageTool, and OpenAlex when you search for papers). A document cannot run code or send your data elsewhere.
- **Files outside your library.** File dialogs run in the native side of the app. Reading or writing a file outside the library folder only works for files you picked in one of those dialogs.
- **Links.** Cmd/Ctrl-click in a document only opens web and mail links.
- **Updates are signed.** The in-app updater only installs versions signed with the project's update key.
