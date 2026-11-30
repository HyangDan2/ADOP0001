# Beta Handover Notes

Written outside the app and imported into Kotoha to prove that a Markdown body can drive a real .docx.

## Scope

- Workspace drawer and kebab menu
- Theme slide toggle
- Source language dropdown

## Checks

| Item | Owner | State |
| --- | --- | --- |
| Drawer | Qoder | done |
| Theme | Qoder | done |
| Kotoha | PO | pending |

```text
gh workflow run deploy.yml --ref beta -f source_sha=<sha>
```

1. Convert the Markdown
2. Download the .docx
3. Re-import it and read the round-trip report
