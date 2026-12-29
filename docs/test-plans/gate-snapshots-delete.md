# Steps to try `orglens snapshots delete`

You asked for the command on 29 December 2026 (decision record [0250](../adr/0250-a-command-deletes-snapshots.md)). The
steps take about ten minutes, and longer where the database is very large. They need no connection.

Please keep the names of an org out of issues and pull requests.

## Before you start

1. Build the current `main`: `git pull; pnpm install; pnpm run build`.
2. **Copy the folder `.orglens` of your workspace to another place**, while no command of OrgLens runs. A deleted
   snapshot cannot be brought back otherwise, and the command has not run on a database of a real org yet.
3. Look how much space the disk has free. The command needs up to twice the size the file has afterwards, and checks it.

## The steps

| #   | Do                                                                         | Expect                                                                                                                                                                                     |
| --- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | `orglens snapshots list`                                                   | Every snapshot with its number. Note the latest of each source.                                                                                                                            |
| 2   | `orglens snapshots delete --keep 2`                                        | A table of the snapshots that would go, what is left of each source, the size of the file, and the command that deletes them. `orglens snapshots list` shows the same snapshots as before. |
| 3   | `orglens impact <component> --source <source> --json`, written into a file | An answer to hold against the one of step 6.                                                                                                                                               |
| 4   | The command of the last line of step 2, with `--yes`                       | Two lines while it works, then which snapshots were deleted, and the size of the file before and after. Please tell me both sizes and how long it took.                                    |
| 5   | `orglens snapshots list`                                                   | The snapshots of step 1 without those of step 2, with the numbers they had.                                                                                                                |
| 6   | The command of step 3 once more, into another file                         | The same file, byte for byte.                                                                                                                                                              |
| 7   | `orglens snapshots delete <a number that was deleted> --yes`               | The error that there is no such snapshot, with the exit code `2`. Nothing is deleted.                                                                                                      |
| 8   | `orglens snapshot <source>` of an org, when you take the next one anyway   | It refreshes the latest snapshot of the source as before.                                                                                                                                  |

If step 4 says that the file was not made smaller, the snapshots are gone all the same and the space is free inside the
file. It says why. Close what reads the database, or free space on the disk, and run `orglens snapshots compact`.

## What these steps cannot show

- What happens where the disk fills up while the file is built anew. The command checks the space first, and SQLite
  leaves the database as it was where a write fails. I tested the check with a made-up disk only.
- A delete while another command reads the database for a long time, such as `orglens analyse`. Run one after the other.
