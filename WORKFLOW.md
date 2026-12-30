# Flujo de trabajo del repo
#
- Repo: https://github.com/alexelmas/gameDNG (rama main).
- git: MinGit portable en C:\Users\aleja\MinGit\cmd\git.exe.
- Token: se guarda en .github-token (no commitear).
- .gitignore: backups/, *.zip, __pycache__/, node_modules/, .github-token.
- Pasos para subir cambios:
  1. Fetch: git fetch "https://alexelmas:<token>@github.com/alexelmas/gameDNG.git" "main:refs/remotes/origin/main"
  2. Stage: git add -A
  3. Commit: git commit -m "..."
  4. Push: git push "https://alexelmas:<token>@github.com/alexelmas/gameDNG.git" main
- Estado actual del repo: público (para Vercel Hobby). Para volver a privado: PATCH /repos/alexelmas/gameDNG con {"private": true}
