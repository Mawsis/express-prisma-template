# Records docs/assets/demo.gif — regenerate with: vhs docs/assets/demo.tape
# Run from the repo root. Records inside a throwaway clone so the real repo
# stays clean; see docs/proof.md for the manual clone-setup steps this assumes.

Output docs/assets/demo.gif

Set Shell "bash"
Set FontSize 16
Set Width 1200
Set Height 650
Set Padding 20
Set Theme "Dracula"
Set TypingSpeed 40ms

Type "cd /tmp/express-prisma-template-demo"
Enter
Sleep 500ms

Type "npm run gen feature"
Enter
Sleep 2s
Type "invoice"
Enter
Sleep 2s

Type "ls src/routes/invoice.Route.ts src/controllers/invoice.Controller.ts src/services/invoice.Service.ts"
Enter
Sleep 1.5s

Type "git diff --stat src/routes/index.ts"
Enter
Sleep 2.5s

Type "npm test -- resource.Validator"
Enter
Sleep 5s
