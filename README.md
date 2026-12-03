# Fastest Top-10 Most Frequent Lines

Entry for make.fun bounty `u-kin-fastest-top-10-most-frequent-lines-b60a8497`.

`main.ts` (Node 22) reads the only `/input/<id>.in` and writes `/output/<id>.out`
with the 10 most frequent lines (`count line`, count desc, ties by byte order).

Design: one `Buffer` for the whole input, native `indexOf` newline scan, a custom
open-addressing hash table over raw byte slices (FNV-1a, full memcmp on collision),
and a top-10 selection without sorting every distinct line. Empty lines are
ignored; a CR is part of its line; the last line without LF still counts.
