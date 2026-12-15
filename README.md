# Molecule viewers

JSmol viewer pages for course problems. Each page is embedded in a problem with an `<iframe>`.

They live here, rather than in the course's Files & Uploads, because the course site no longer
runs scripts in uploaded HTML files ("Blocked script execution ... the document's frame is
sandboxed"), and JSmol is all script.

## Using a viewer in a problem

Once GitHub Pages is turned on for this repository (Settings → Pages → deploy from a branch,
folder `/`), each page has an address like:

    https://joemartis.github.io/jmol/Quiz5_Sak5Gal4_1D66.html

In the problem, change the iframe's `src` from `/static/...` to that address and leave the rest
as it is:

```html
<iframe src="https://joemartis.github.io/jmol/Quiz5_Sak5Gal4_1D66.html" width="817" height="700"></iframe>
```

## What is here

| Path | What it is |
| --- | --- |
| `Quiz*.html` | The viewer pages. File names match the originals. |
| `viewer.css` | Shared layout (800 × 600 viewer with buttons below). |
| `structures/` | Structure files the pages load. |
| `jsmol/` | JSmol 16.5.7 (`JSmol.min.js` and the `j2s` folder it loads its code from). |
| `*_molstar.html`, `molview.js`, `molview.css`, `molstar/` | The Mol* pages; see below. |
| `.nojekyll` | Tells GitHub Pages to serve `jsmol/j2s/_ES6`, which it would otherwise skip. |

## Pages

| Page | Structure | Status |
| --- | --- | --- |
| `Quiz1_JsMOL_3E0D.html` | `structures/3E0D.pdb` | Works. |
| `Quiz1_Jsmol_4G70.html` | `structures/4G7O.pdb` | Works, with the RNA polymerase drawn as a cartoon. It switches to the original surface once `4G7O_surface.jvxl` is added to `structures/`. |
| `Quiz2_CarD_Jsmol.html` | `structures/full_align_patchhighlight_colors.pse` | Works. The surface is drawn as dots while the view is dragged, to keep rotation responsive. |
| `Quiz5_Sak5Gal4_1D66.html` | `structures/1D66.pdb` | Works. Rebuilt from the problem text because the original page was not available, so it has only a "Return to default view" button. |
| `Quiz6_Jsmol_4U7B.html` | `structures/4U7B.pdb` | Works. |

## Mol* pages

A second set of pages draws the same structures with [Mol*](https://molstar.org/), which uses the
graphics card and stays smooth on the large structures.

| Page | Structure | Follows |
| --- | --- | --- |
| `Quiz1_3E0D_molstar.html` | `structures/3E0D.pdb` | `Quiz1_JsMOL_3E0D.html` |
| `Quiz1_4G7O_molstar.html` | `structures/4G7O.pdb` | `Quiz1_Jsmol_4G70.html` |
| `Quiz2_CarD_molstar.html` | `structures/CarD_session_*.pdb` | `Quiz2_CarD_Jsmol.html` |
| `Sak5_molstar.html` | `structures/1D66.pdb` | `Quiz5_Sak5Gal4_1D66.html`, with extra views |
| `Quiz6_4U7B_molstar.html` | `structures/4U7B.pdb` | `Quiz6_Jsmol_4U7B.html` |

Each page is a short settings block (`window.MOLVIEW`) saying what to draw, in which colors, and
which buttons to offer. `molview.js` turns that into the page and `molview.css` lays it out; the
format is described at the top of `molview.js`. `molstar/` holds the Mol* 5.14.0 viewer (MIT).

- Structure files are loaded unmodified. A page only chooses what is drawn and where the camera looks.
- Chains, colors and buttons were copied from the JSmol pages. The saved viewpoints ("Move to View
  1" and so on) were recovered by measuring where JSmol draws a sample of atoms for each one.
- Mol* cannot open a PyMOL session, so the CarD page uses `CarD_session_CarD.pdb` and
  `CarD_session_RNAP_DNA.pdb`: the session's own coordinates for the molecules it displays, exported
  with JSmol and checked against the session atom for atom (identical names and numbering,
  coordinates within 0.0005 Å). The session's fourth molecule is never displayed and is left out.
- The Sak5 page adds views that draw the residues near the metal ions, the DNA and the other
  domain. Those lists are computed from the coordinates with the distance cutoffs given in its
  captions.

The `.pdb` files are the standard Protein Data Bank entries (snapshot of 2026-01-01). If the
course used edited copies, replace them with the ones from the course's Files & Uploads.

## Adding a viewer

Copy an existing page, change the file it loads and the Jmol script, and put any new structure
file in `structures/`. Keep the variable name `myJmol1`, which the buttons use.

In a Jmol script, atom sets inside braces must use `or`, not commas:
`zoomto 0 {:a or :b} 0` works and `zoomto 0 {:a,:b} 0` is an error.

## Trying a page on your own computer

The pages must be served by a web server; opening the file directly will not load the structure.

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000/`.

## Credits

JSmol is part of [Jmol](https://jmol.sourceforge.net/), distributed under the LGPL; see
`jsmol/LICENSE.txt` and `jsmol/COPYRIGHT.txt`. Structures are from the
[Protein Data Bank](https://www.rcsb.org/).

## A trap when writing buttons

Do not name a script variable `defaultView` (or anything else that is a property of `document`).
Inside an `onclick="..."` attribute the browser looks names up on the page's `document` first,
so `defaultView` there means the browser window, not your script, and the button does nothing.
