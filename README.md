# Molecule viewers

JSmol viewer pages for course problems. Each page is embedded in a problem with an `<iframe>`.

They live here, rather than in the course's Files & Uploads, because the course site no longer
runs scripts in uploaded HTML files ("Blocked script execution ... the document's frame is
sandboxed"), and JSmol is all script.

## Using a viewer in a problem

The site is published on Cloudflare from this repository (GitHub Pages also works), and
each page has an address like:

    https://jmol.joemartis.workers.dev/Quiz5_Sak5Gal4_1D66.html

In the problem, change the iframe's `src` from `/static/...` to that address and leave the rest
as it is:

```html
<iframe src="https://jmol.joemartis.workers.dev/Quiz5_Sak5Gal4_1D66.html" width="817" height="700"></iframe>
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
| `Quiz1_Jsmol_4G70.html` | `structures/4G7O.pdb` | Works, with the original RNA polymerase surface (`structures/4G7O_surface.jvxl`). |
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
- "Enhanced rendering" (on by default except on touch devices, with a checkbox to turn it off) adds
  soft shading in crevices, a second light, thin outlines, a slightly glossy finish and a backdrop
  that fades toward the edges. It changes lighting only, never what is drawn or its base color, and
  costs roughly half again as much graphics work per frame.
- Chains, colors and buttons were copied from the JSmol pages. The saved viewpoints ("Move to View
  1" and so on, and CarD's opening view) use the original eye position, aim and lens angle, solved
  from JSmol's own rotation matrix and the screen positions of about 400 atoms (agreement about one
  pixel). In a frame narrower than 4:3 the lens opens so everything in the original picture shows.
- `4G7O_surface.ply` is the course's surface, `4G7O_surface.jvxl`, as decoded by JSmol: the same
  22,447 points and 43,175 triangles in a format Mol* reads. Pointing at it does not name a residue.
- Helices and strands follow the PDB entry. JSmol leaves out a helix that starts on the residue
  where the previous one ends, so its ribbons lack 63 helix residues in 4U7B and 25 in 3E0D.
- Mol* cannot open a PyMOL session, so the CarD page uses `CarD_session_CarD.pdb` (chain A of the
  session's 4L5G) and `CarD_session_RNAP_DNA.pdb` (its 1L9Z): the session's own coordinates for the
  molecules it displays, checked against the session atom for atom (identical names and numbering,
  coordinates within 0.0005 Å). CarD's helix and strand records are also the session's own, read
  from the `.pse` file; without them Mol* works out its own, which differed at 15 residues. The
  session also holds 3MLQ and chain B of 4L5G, which it never displays; they are left out.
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

## The Search (`discovery.html`)

A 10 to 15 minute experience about how Cas9 finds one stretch of DNA, meant to be fun and separate from
the graded problems: it uses PDB entry 4UN3, which no quiz uses.

- **Hunt.** Three rounds. Players find that reading every place is slow, work out for themselves what
  tells the virus from the bacterium's own copy (the GG tag, or PAM), then use the tag, then choose
  between speed and accuracy. It ends with a design question about how long the tag should be.
- **Look inside.** `Cas9_molstar.html` in a frame. Each question asks for a guess first.
- **Explain it.** Guesses, findings and the student's own words, kept only in their browser.

Why it is built this way: guessing before seeing an answer helps people remember it; points and badges do
little for lasting interest, so there are none; and decoration that does not carry the idea hurts
learning, so every effect stands for something in the science.

Every distance, and the guide and tag letters, come from `structures/4UN3.pdb`. The time costs are
invented, and the page says so. Add `?dna=<number>` to give a whole class the same boards. Players who
cannot use the 3D view can answer from a list.

## Accessibility

What the pages do:

- **Keyboard.** Every button and checkbox is reachable with Tab. On the Mol* pages the 3D view itself
  takes focus: arrow keys rotate, `+` and `-` zoom, Home or R returns to the starting view, and the
  number keys switch views.
- **Screen readers.** Each view has a caption that says in words what is drawn (the text alternative
  to the picture); it is announced when the view changes. Pages have a language, a heading and
  landmarks, and the scan with axe-core (WCAG 2.1 A and AA rules) reports no violations.
- **Color.** The structure colors are the course's own, which the problem text refers to, and some
  pairs are hard to tell apart with color-vision deficiency. So color is never the only cue: the
  legend names each color, and the readout names what a chain is ("chain B (Sak5 domain 2)").
- **Motion.** Camera moves are instant when the system asks for reduced motion. Spin and the tour
  only run when switched on, and can be switched off.
- **Touch.** A tap identifies an atom, and controls are finger-sized.

What they do not do:

- Identifying a single atom and measuring a distance need a pointer (mouse or touch). There is no
  keyboard way to pick an atom.
- The JSmol pages cannot be rotated from the keyboard. Each links to its Mol* version.
- A caption describes a view; it cannot convey everything a sighted student can find by exploring.
  If a question depends on something only visible in the 3D view, give the answer path in text too.

When embedding a viewer, give the iframe a `title`, which screen readers announce:

```html
<iframe src="https://jmol.joemartis.workers.dev/Sak5_molstar.html" title="3D structure of the Sak5 DNA-binding domain bound to DNA" width="817" height="700"></iframe>
```
