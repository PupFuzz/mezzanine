# Attribution — the asset manifest

**Every asset file in this repository has a row below, and the build fails when one does not.**
The manifest is the contract; [`bin/asset-provenance.py`](../bin/asset-provenance.py) is the
enforcement, and [`docs/design/FLOOR.md § 10.1`](design/FLOOR.md#101-the-manifest-and-the-two-gates)
is the specification both answer to.

A missing row is an asset whose licence nobody recorded, which is the only way an incompatible
asset ever ships. This repository is **MIT** ([`docs/PLAN.md § 0`](PLAN.md#0-decisions-register)
D-02) and public, so an asset whose terms are stricter than the repository's is a term the
repository cannot honour.

## The rules a row lives under

- **The licence allowlist is closed: `CC0-1.0`, `ISC` and `MIT`.** Anything else — `CC-BY-*`,
  `CC-BY-SA-*`, any `-NC` or `-ND` term, `Apache-2.0` and every other permissive licence nobody
  has ruled on, "free for personal use", or an asset with no stated licence — is refused.
  **Widening this list is an operator decision, never an implementer's.** `ISC` was admitted by
  operator ruling on **2026-08-31** (card#8301): it is attribution-only and functionally MIT, so
  it is not stricter than this repository's own terms, and the list exists to keep **copyleft and
  non-commercial** terms out rather than to choose between two attribution licences. It admits
  ISC, **not permissive licences as a class** — `Apache-2.0` still fails.
- **A row obliges its licence's notice, in every file that owes it, and the gate checks all of
  them.** `MIT` and `ISC` both grant only *"provided that … this permission notice appear in all
  copies"*; `CC0-1.0` is a public-domain dedication and obliges none. So as soon as any row here
  declares such a licence, **this file** must reproduce that licence's permission notice, and as
  soon as the character tree holds a **port** — a `licensed` row under `resources/characters/` —
  `resources/characters/LINEAGE.md` must exist and reproduce the notice of every licence that tree's
  rows declare — [`FLOOR.md § 10.2`](design/FLOOR.md#102-characters-original-creatures-drawn-by-code)
  asks a port for both homes. A tree of first-party files only owes no lineage file (card#11046). Matched as the licence's own text, because a link is not a
  reproduction and neither is the label. ⭐ **The gate reads the obligation off the same table its
  allowlist is derived from**, so a licence cannot be admitted without its notice being decided —
  which is the defect card#8301's review found: admitting `ISC` had widened the list and left the
  lineage half of the check asking for MIT's.
- **The `origin` column is closed at two, and it is a *type*, not a note.** `first-party` means
  drawn or written **for this repository** — its source URL must be **this repository's own**.
  `licensed` means obtained from **outside** — its source URL must be a genuine external one.
  A row with no `origin`, an `origin` outside the pair, or an `origin` its own URL contradicts
  fails the build by name. **A `first-party` row pointing at somebody else's repository is the
  one lie in this class a machine can catch**, and it is caught; the much larger class it
  cannot catch is named under *What a green gate does not mean* below.
- **The SPDX column takes an identifier, not prose.** "Free to use" is not a licence.
- **`retrieved` records which licence was accepted**, because a licence can change after the
  fact and the row is the evidence of what the terms were on the day.
- **The SHA-256 is of the file as vendored**, so a later edit or replacement of the *bytes* is
  visible without re-reading the source. **This means editing a listed file reds the gate until
  its row is refreshed. That is the column working, not the column costing.** Recompute one row
  with `sha256sum <path>` and paste it; there is deliberately no script that rewrites the table,
  because a helper that silently re-syncs the hashes would defeat the only thing the hashes do.
- **The asset root is `resources/` at the repository root, entire** — declared in one place,
  `ASSET_TREES` in `bin/asset-provenance.py`. Not a list of named subdirectories: an enumeration
  leaves a hole the day somebody adds a tree without editing the tuple, and that tree would then
  be covered by no gate while the build stayed green. Laravel's own resources are at
  `server/resources/` (`docs/PLAN.md § 0` D-16) and are **not** scanned — they are application
  code, not assets, and owe no provenance rows.

## The manifest

Seven columns, in the order [`FLOOR.md § 10.1`](design/FLOOR.md#101-the-manifest-and-the-two-gates)
sets out. The gate parses **only** what is between the two markers, and exits 2 — unmeasurable,
never a pass — on any structural surprise it finds there. **A manifest still written in the old
six columns is exit 2 rather than a pass**, deliberately: a manifest with no `origin` column
declares no origin for anything, and reading it as though it did would be the gate inventing the
very fact it exists to check.

<!-- asset-manifest:begin -->

| Path | Origin | Source URL | Author | SPDX | Retrieved | SHA-256 |
|---|---|---|---|---|---|---|
| `resources/characters/creatures.js` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-11-15 | `3a5391829ef25e9c6885b2e02b25413b440659e4ef21f4fd0949a3507377d35f` |
| `resources/characters/creatures-3d.js` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-11-15 | `a10b758886bbaa78ad44e67634aa087e2911aca50bc7807dc6c89a65db1050b9` |
| `resources/characters/seed.js` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-10-27 | `b9beb6d4ab7b068efec6a52b0cb2aa1062a2caaa6daea5365148be8b8b67c7eb` |
| `resources/characters/index.js` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-11-15 | `1fcbd461b471aee7e8cbc181de3026c1535e2da674e5825645c05c2cb167e7bc` |
| `resources/floor/tiles/floor-plane.tsx` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-12-29 | `a52d6a2b5fa468e1517c93038a0e008f5ae294a9152772e963d567058b962928` |
| `resources/floor/tiles/floor-plane/wall-strip.svg` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-10-04 | `7e3c516867896cf61896d9e8557c9c0b8f349408432dca2b1d58d569202426d6` |
| `resources/floor/default.tmj` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-09-12 | `3364b319671e55ad76a118671d04e2a3405adba09ed680cd762072fc4f05cca2` |
| `resources/floor/furniture-box.js` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-10-28 | `d92bd0a74ac0e0c99a08ef0e9cc9f72a1253cf91419c741ec723c5cfcfa724da` |
| `resources/floor/acts.js` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-12-28 | `b098aa9298f1c146bd42f9d5c02f5041584d7b48d3139cb14b5c54db6d89c0cc` |
| `resources/floor/themes/index.js` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-12-29 | `ea9e204525d69ed8209df0ad9f99db29b1bda3cf23b8d043bce891e7e3a81312` |
| `resources/floor/themes/studio/theme.js` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-12-29 | `e76d173279a5ebdc4f7ccc17aa66cf1670ac8988062f299ea5cd2d92560557b3` |
| `resources/floor/themes/studio/pieces-3d.js` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-12-29 | `dc73049e3c092608450b8e3960b2922103bb0067728bd4e0cdc79bf9f4d56584` |
| `resources/floor/themes/cottage/theme.js` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-12-29 | `c83b35fe835a9ec41c5be89284c4ca9e69f6d4f851e1a36bfba756bfe9418ccb` |
| `resources/floor/themes/cottage/pieces-3d.js` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-11-14 | `3f98cb81162d1809955d811c937123adcfbdfe598a1ab2a4a8799c80c149eb1a` |
| `resources/floor/themes/paint.js` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-12-27 | `1f6045e45ba90757da870fd7676317de3d85d4409aabe6bf7884d725bbf0cf0e` |
| `resources/floor/themes/parts-3d.js` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-12-01 | `db8555c5c7acc3132d01a009ed8e29eb2ae419fe5a8f30485bd14b32b40548f0` |
| `resources/floor/themes/pet.js` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-12-29 | `ed99c3dce63b5149e0290772240485379f445c9288232e3fd9226ec2d6afa25f` |
| `resources/floor/tiles/floor-plane/accent.svg` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-10-07 | `437c9295c17acba54ee563516aa8f24ad73431b1a9e6d25bd72013c97de6fdd3` |
| `resources/floor/tiles/floor-plane/armchair.svg` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-10-07 | `abe8944932787bd3372ef18f059f37166960e36bc1df9cc0102612dc7357e670` |
| `resources/floor/tiles/floor-plane/book-pile.svg` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-10-07 | `37fb464552f477fe02ebe0157ff19dac9319425a1ef0693a9d36a85be350ca08` |
| `resources/floor/tiles/floor-plane/bookcase-tall.svg` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-10-07 | `59819474837e250a6904af47347c0167119dc602d27995bb75e69bdb10bcc32e` |
| `resources/floor/tiles/floor-plane/bookcase.svg` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-10-07 | `efad27f946275280fd4c11e3fff29059bd93e839f1d4f48039b7200de266743c` |
| `resources/floor/tiles/floor-plane/cushion.svg` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-10-07 | `13cccd8bb560d5211cb6764be7ad676e8183bb00862ddcfcca89d6e43c59ec3f` |
| `resources/floor/tiles/floor-plane/floor-lamp.svg` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-10-07 | `a6643461838d7e030d3d38ab4f765d344a10861c356f8520d3447a925efaa8a8` |
| `resources/floor/tiles/floor-plane/plant-large.svg` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-10-07 | `e662c7e51a250d158537522d22c01eef522ec921288400c536174b93d962d3a0` |
| `resources/floor/tiles/floor-plane/plant-narrow.svg` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-10-07 | `6861306033201eab9a13a698005c451e137820cfb4c6b6080536b188fc6c2a31` |
| `resources/floor/tiles/floor-plane/plant.svg` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-10-07 | `1cf4c0c61b87f54750c93332abea6783328e6f2df238144daf3aae804210dfb7` |
| `resources/floor/tiles/floor-plane/snack-table.svg` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-11-02 | `dfd1836bc5ca5e512fc34a9b6a01635b762a41ec149d3d30b7e3d2248dcf19dc` |
| `resources/floor/tiles/floor-plane/snack-table-low.svg` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-11-02 | `4963e1ae7c30b13f8547528a7be5b4c9ae20f509ed8f64760c6665d2d437406e` |
| `resources/floor/tiles/floor-plane/restroom-door.svg` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-11-14 | `fa390fd1234a65480d11970fd3d9949476cab1350d991e78fd2c849975e497f8` |
| `resources/floor/tiles/floor-plane/aquarium.svg` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-11-04 | `94ab95ceedab9ac89642330bc2c8b823579e80e0b4a5ce01fa788fe99dd736b4` |
| `resources/floor/tiles/floor-plane/bean-bag.svg` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-11-04 | `280f24018fe554c51c403d128c3b2b1f2a3924dac0f42aca8de8046c6a18f7a7` |
| `resources/floor/tiles/floor-plane/coat-rack.svg` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-11-04 | `3f9b1c96f2e9beb40c6adaf50b0cebd09ea7c995454953f709399169bbdeb433` |
| `resources/floor/tiles/floor-plane/copier.svg` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-11-04 | `97e3aefd222d5d2115aeff7a5e49c996b1653c00e8b0c2cdd32bd13a71a61aa0` |
| `resources/floor/tiles/floor-plane/filing-cabinet-low.svg` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-11-04 | `e3a7da7b8f7c4bf28266d3d835cb8689b2e97de53689b2b29e3475289cd1ea1b` |
| `resources/floor/tiles/floor-plane/filing-cabinet.svg` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-11-04 | `ab4e874460b21283045127f8bc95e74f36d74145faf86a108bee3ad1e32dd868` |
| `resources/floor/tiles/floor-plane/globe.svg` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-11-04 | `0a09bfaa1e4ca023809a7deda5afa0b79110efe2daea2709eec32ca9d17385e1` |
| `resources/floor/tiles/floor-plane/pet-bed.svg` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-12-29 | `7093143128df7230f6dd683473915114ba6df1f7169eea1c0e0c027e2e13f9f9` |
| `resources/floor/tiles/floor-plane/water-cooler.svg` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-11-04 | `f4677b63a1c80497156d9e48cc5643e7b0a37f4c4994bc48b2e7446e12650ab6` |
| `resources/floor/tiles/floor-plane/whiteboard.svg` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-11-04 | `3e695bde0dcaec0e978b622b00927e618f43b089796b399523bd28b53d4e5753` |
| `resources/floor/models/kenney-furniture-kit/map.js` | first-party | https://github.com/PupFuzz/mezzanine | Mezzanine contributors | MIT | 2026-12-29 | `d18d70e4525a60e887ff324cfdf1c800eaf46a99bd08b4cadb41d498b05f1eab` |
| `resources/floor/models/kenney-furniture-kit/bookcaseOpen.glb` | licensed | https://kenney.nl/assets/furniture-kit | Kenney | CC0-1.0 | 2026-11-11 | `750702218d68c062b15dfef6ab06a4014d1cfa8bd05f02e57c53b7e13bec157c` |
| `resources/floor/models/kenney-furniture-kit/books.glb` | licensed | https://kenney.nl/assets/furniture-kit | Kenney | CC0-1.0 | 2026-11-11 | `b8dc56e5d29f6fc1f4727fccb1b9642627fee9942c48060a00034e98df02701c` |
| `resources/floor/models/kenney-furniture-kit/chairDesk.glb` | licensed | https://kenney.nl/assets/furniture-kit | Kenney | CC0-1.0 | 2026-11-11 | `46406619186034cbe92b19b79a5f1a8e3f442a17a70a7524ef2c0ad0f35095c6` |
| `resources/floor/models/kenney-furniture-kit/coatRackStanding.glb` | licensed | https://kenney.nl/assets/furniture-kit | Kenney | CC0-1.0 | 2026-11-11 | `d8231c22dab63ceb9fc8678f6c8ceafc62afa8726b51a73b4ce349043d3cdc91` |
| `resources/floor/models/kenney-furniture-kit/computerScreen.glb` | licensed | https://kenney.nl/assets/furniture-kit | Kenney | CC0-1.0 | 2026-11-11 | `5942cbad29a2d2b956619569926e81d50a4174403d592fece6556e57632dc643` |
| `resources/floor/models/kenney-furniture-kit/desk.glb` | licensed | https://kenney.nl/assets/furniture-kit | Kenney | CC0-1.0 | 2026-11-11 | `0164fe828f028b321730fb8c74502e353583f751be74da1682d42fff7d3c5a42` |
| `resources/floor/models/kenney-furniture-kit/lampRoundFloor.glb` | licensed | https://kenney.nl/assets/furniture-kit | Kenney | CC0-1.0 | 2026-11-11 | `50fe1b5b588edf15bfa9cc880f71a02a4fda6036350b24733d0ef4de5cc5e908` |
| `resources/floor/models/kenney-furniture-kit/lampRoundTable.glb` | licensed | https://kenney.nl/assets/furniture-kit | Kenney | CC0-1.0 | 2026-11-11 | `75bb644caaa3da003b4fcad7a931722dd61cd2858aab70cf660021d5061fa1b2` |
| `resources/floor/models/kenney-furniture-kit/loungeChair.glb` | licensed | https://kenney.nl/assets/furniture-kit | Kenney | CC0-1.0 | 2026-11-11 | `ddfe6bc4b3451bca61666d7b614552d6ed2a03d82fc76244b72ae3155874dc6c` |
| `resources/floor/models/kenney-furniture-kit/loungeSofa.glb` | licensed | https://kenney.nl/assets/furniture-kit | Kenney | CC0-1.0 | 2026-11-11 | `1886b811c0d3ad0d8525a4fd43adf4112c497c8e0ed906f06877ca3517f4c7dd` |
| `resources/floor/models/kenney-furniture-kit/pillow.glb` | licensed | https://kenney.nl/assets/furniture-kit | Kenney | CC0-1.0 | 2026-11-11 | `6fae7c190d0b676ef3efd35e5178cef21dffb5c80e1257d8b537ad424da0e5f6` |
| `resources/floor/models/kenney-furniture-kit/pottedPlant.glb` | licensed | https://kenney.nl/assets/furniture-kit | Kenney | CC0-1.0 | 2026-11-11 | `5b760eda2766f75fda36b2c5df652a1662f82981ef64cd8fa7fe7bcd386b3a15` |
| `resources/floor/models/kenney-furniture-kit/table.glb` | licensed | https://kenney.nl/assets/furniture-kit | Kenney | CC0-1.0 | 2026-11-11 | `ff1a94498d023957f4bc3ff6f55a7a82977d336dbf01a573b3364f03afe5ff61` |
| `resources/floor/models/kenney-furniture-kit/tableCoffee.glb` | licensed | https://kenney.nl/assets/furniture-kit | Kenney | CC0-1.0 | 2026-11-11 | `e38bea760fbd514efbb75528d09b4752c91af44677bbb97e6d4386c263525179` |
<!-- asset-manifest:end -->

**Why first-party files are listed too.** The character tree's files — `creatures.js`,
`creatures-3d.js`, `seed.js` and `index.js` — were written here, not taken from anywhere, and they are still under an
asset tree, so they still get rows. The alternative is an exemption the author declares for their own
files, which is exactly the judgement Gate 1 exists to take out of the author's hands: "this one is
mine, it doesn't need a row" is how the one file that *did* come from somewhere else eventually gets in.

## The characters — first-party since card#11046

Every character is an original animal, vegetable or fruit creature drawn by the code in
`resources/characters/`, written for this repository
([`FLOOR.md § 10.2`](design/FLOOR.md#102-characters-original-creatures-drawn-by-code)). The tree
**holds no port**: the munder-difflin generator it held from card#7340 to card#11046 — and its
`LINEAGE.md` and its `licensed` row — left whole, because no line of upstream's ships any more, read
file by file in § 10.2. Its record stays in git at card#7340's commits and in `docs/PLAN.md § 0`'s
D-07 appends. `upstream's commercial tilesets are never vendored` (D-07's last clause) is untouched.

**MIT obliges reproduction of the copyright notice and the permission notice, and a link is not
a reproduction.** Every `first-party` row above declares `MIT` — this repository's own licence — so
the notice is here in full, as [`LICENSE`](../LICENSE) carries it:

```
MIT License

Copyright (c) 2026 PupFuzz

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

**Gate 2 runs over ALL of `resources/`, not just the character tree** (card#7913) — the same
population Gate 1 walks — and gained a **third clause** for the Tiled formats: layer data stored
plainly as CSV, and **no embedded tileset image** — and, with card#13033 stage 2, a **fourth clause** for
`.glb` models: every buffer and image carried inside the file, so the file's own row covers each.
[`FLOOR.md § 10.1`](design/FLOOR.md#101-the-manifest-and-the-two-gates)
owns the clauses and the admitted file types, and this file does not restate them.

## The floor — first-party since card#11046's row 22

**Every `resources/floor/` row is `first-party` / `MIT` except the 3-D floor's furniture models**, which are
Kenney's CC0 kit, below. The bridge tileset that stood here from
**2026-09-12** — Kenney's CC0 **Furniture Kit**, chosen by the operator *explicitly as a bridge to
first-party vector art* — left the tree with its rows and its `LINEAGE.md` at
[`FLOOR.md`](design/FLOOR.md) Appendix B row 22 (card#11046), when the art it bridged to landed: the
floor's **theme** draws every piece of a floor that carries no fact, as code
([`FLOOR.md § 10.6`](design/FLOOR.md#106-themes--a-floors-design-and-the-house-theme)). The plank and rug
tiles of the floor tileset left with it.

**What the rows cover now, and what they do not.** The theme registry (`themes/index.js`) and each
theme's module (`themes/<name>/theme.js`) are code that DRAWS: the drawings are not files and have no
rows, the source is the asset, and Gate 2 reads it. The floor tileset (`tiles/floor-plane.tsx`) declares
a `kind` on every tile, and each tile's image is an authoring **marker** for Tiled — a plain labelled
outline the floor never draws, which a reader who mistook it for the art is told by the marker itself.
The shipped default map (`default.tmj`) places those kinds. ⚠ **No gate inspects what a theme MEANS to
draw**, as no gate does for the creatures: AT-D3-25's theme gates hold the form — every document
well-formed, self-contained, wordless and taking no seat state — and review carries the look.

**Two things an authored map needs, from `FLOOR.md § 10.1` clause 3:** export it with the tile layer
format set to **CSV**, and let the tileset be **referenced** by path rather than embedded. Both are Tiled
export settings, and both fail the build if they are wrong.

**The image-collection shape stays tested.** The floor tileset is an **image-collection** tileset,
`columns="0"` with one `<tile><image source="…"/></tile>` per marker — the shape the kit's tileset first
brought into the tree — and `bin/asset-provenance.selftest.py` keeps it as a control **and** two REDs of
its own.

## The 3-D floor's furniture — Kenney's Furniture Kit, since card#13033 stage 2

`resources/floor/models/kenney-furniture-kit/` holds `.glb` files from Kenney's **Furniture Kit**
(<https://kenney.nl/assets/furniture-kit>), the operator's answer Q1 A of 2026-11-11
([`FLOOR.md` § 14](design/FLOOR.md#14-open-questions-for-the-review-loop) item 49): the 3-D floor's furniture from
the kit, recoloured per theme, and a first-party piece for each kind it lacks. Each file is a `licensed` /
`CC0-1.0` row above. CC0 is a public-domain dedication and obliges no notice; Kenney asks for credit and does not
require it, and this paragraph gives it.

- **The terms, as the archive states them** — its root `License.txt`, *Furniture Kit (2.0)*, *Creation date:
  20-10-2018 16:21*: *"License: (Creative Commons Zero, CC0)"*, then
  `http://creativecommons.org/publicdomain/zero/1.0/`, then *"This content is free to use in personal, educational
  and commercial projects."* The kit's page states *"Creative Commons CC0"*.
- **The archive** — `kenney_furniture-kit.zip`, retrieved 2026-11-11 from the page's download, sha256
  `e67652d0932cee41683f74711c03d3e192a2af9979ef8e6b237711f5482d46b0`. It carries each model as DAE, FBX, glTF binary,
  OBJ and STL (`Models/GLTF format/` holds the `.glb` set), plus isometric and side renders as PNG.
- **What was taken** — only the `.glb` files the kind map (`map.js`, beside them) names, byte for byte, under
  their upstream names. Their materials are named flat colours (`baseColorFactor`): no textures, no images and no
  vertex colours — the form the design's recolour reads (`plan-13033-stage2-3d-floor.md` § 3.4).
- **What was deliberately not taken** — every other model, every other format, and the renders: the map names
  what the floor stands, and an unmapped file is a file nobody draws (`tools/floor-models/selftest.mjs` holds the
  directory to the map both ways).

## Third-party code under `server/public/js/vendor/`

Code a page loads, not an asset, so it has no manifest row: the gate's trees are `resources/` alone.

- **Three.js 0.187.0 (r187), MIT** — `server/public/js/vendor/three/three.module.js` and
  `three.core.js`, from the npm package `three`. The licence notice MIT requires is the package's
  own `LICENSE` beside them, and it is not copied here. Each file's header names its source, the
  version and the upstream sha256, and `bin/vendor-pin-check.sh` pins each body and holds the
  header's version equal to `server/package-lock.json`'s. The design is
  [`plan-13033-3d-view.md § 5`](design/plan-13033-3d-view.md#5-threejs--where-it-comes-from-how-it-is-pinned-how-it-is-attributed).
  The addons the 3-D floor uses (card#13033 stage 2) are the same package at the same version, under
  `vendor/three/examples/jsm/` at their upstream paths — `loaders/GLTFLoader.js`, `utils/BufferGeometryUtils.js`,
  `utils/SkeletonUtils.js`, `renderers/CSS2DRenderer.js`, `loaders/SVGLoader.js`, `controls/OrbitControls.js` —
  under the same `LICENSE`, each pinned the same way; the design is
  [`plan-13033-stage2-3d-floor.md § 5`](design/plan-13033-stage2-3d-floor.md#5-the-libraries--vendoring-pinning-attribution).

## What a green gate does not mean

Stated because a provenance check is exactly the kind of thing people over-read:

- ⚠ **IT DOES NOT MEAN A ROW IS TRUE, and since 2026-08-27 that is the headline caveat rather
  than a footnote.** Gate 2 used to assert an *absence*, and an absence needs no truthful claim
  from anybody — the gate could see for itself. It now rests on a declaration. Vendor somebody
  else's commercial art as a `.png`, write `first-party` / `MIT` in its row, and every check in
  this repository passes. What stands in its place is the closed licence allowlist, the
  `origin`/URL consistency check, the *what was deliberately not taken* section of the lineage
  file, [`FLOOR.md § 10.5`](design/FLOOR.md#105-the-ip-line--stated-and-unenforceable-by-gate)'s
  IP line, and **review** — which is doing more of the work than it used to and is told so here.
  [`FLOOR.md § 10.1`](design/FLOOR.md#101-the-manifest-and-the-two-gates) names the whole
  residue. The trade was taken because the alternative was a gate that kept asserting an absence
  the product no longer has, which proves nothing at all while looking exactly as green.
- **No gate can see a character somebody else owns.** Nothing that reads file types, hashes and
  licence strings can look at a drawing and recognise a franchise character in it. FLOOR § 10.5
  states that rule and states that **review**, not this file, enforces it.
- **Clause 1 trusts the extension.** It classifies by suffix and sniffs no magic bytes, so an
  `.avif` renamed to `.png` passes it. That is a known gap rather than an oversight — clause 1
  exists to refuse the format nobody anticipated, not to defeat somebody deliberately hiding
  one, and the first bullet already concedes the deliberate case.
- **Nothing that inspects a directory can refuse code that fetches upstream art at run time.**
  FLOOR § 10.1 names this residue; the lineage file's deliberate-omissions section and human
  review are what stand against it.
- **Only `resources/` is measured.** An image parked elsewhere in the repository — under
  `server/`, `docs/` or `tools/` — is invisible to this gate.
- ⛔ **This bullet used to say the gate was not a required status check. It was false for eight
  days** — `asset-provenance` was added to both branch rulesets on 2026-08-31 and no document
  moved with it, so this file told a reviewer that a red here did not block a merge while it did.
  **Which checks are required is a repository-settings fact, and no copy of it lives here**:
  [`docs/VERSIONING.md § Branch model`](VERSIONING.md) is its one home and carries the API command
  that re-derives it. Adding a workflow still does not make it required — that is a
  repository-settings act, and it is the part of this that has not changed.
