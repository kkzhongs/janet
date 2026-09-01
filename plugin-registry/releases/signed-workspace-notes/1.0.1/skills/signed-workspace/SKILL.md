---
name: signed-workspace
description: List files in the current authorized workspace using a signed Plugin package.
allowed-tools:
  - list_dir
  - read_file
---

# Signed Workspace Notes

List the files in the currently authorized workspace. For each file, report its
relative path and size. Do not access paths outside the workspace and do not
modify files.
