// Mol* viewer for the Sak5 DNA-binding domain / DNA structure (PDB 1D66).
//
// The structure file is loaded unmodified. Every view only chooses what to draw and where the
// camera looks. The residue lists below were computed from the coordinates in structures/1D66.pdb:
//   metal:    side chains with an atom within 3.2 A of a Cd ion
//   dna:      protein residues with an atom within 3.5 A of the DNA
//   dimer:    residues with an atom within 4.0 A of the other protein chain

(function () {
  'use strict';

  var STRUCTURE_URL = new URL('structures/1D66.pdb', window.location.href).href;

  var COLOR = {
    A: '#915C94',        // Sak5 domain 1 (purple)
    B: '#E8724A',        // Sak5 domain 2 (orange)
    dna: '#F2F2F2',      // DNA carbons
    metal: '#5CAA54',    // Cd2+
    N: '#3B6BFF', O: '#FF3B30', P: '#FF9500', S: '#FFD60A',
    background: '#0b0e14'
  };

  var RESIDUES = {
    metal: { A: [11, 14, 21, 28, 31, 38], B: [11, 14, 21, 28, 31, 38] },
    dna: { A: [8, 9, 15, 17, 18, 20, 21, 23, 43, 49, 50, 51], B: [9, 10, 15, 17, 18, 20, 21, 46, 49, 50, 51] },
    dimer: { A: [46, 47, 48, 49, 50, 51, 53, 54, 57, 58, 60, 61, 64], B: [46, 47, 48, 49, 50, 51, 53, 54, 57, 58, 60, 61, 64] }
  };

  // Three-letter names for the labels, read from the same file (chains A and B are identical).
  var NAMES = { 8: 'GLU', 9: 'GLN', 10: 'ALA', 11: 'CYS', 14: 'CYS', 15: 'ARG', 17: 'LYS', 18: 'LYS', 20: 'LYS',
    21: 'CYS', 23: 'LYS', 28: 'CYS', 31: 'CYS', 38: 'CYS', 43: 'LYS', 46: 'ARG', 47: 'SER', 48: 'PRO', 49: 'LEU',
    50: 'THR', 51: 'ARG', 53: 'HIS', 54: 'LEU', 57: 'VAL', 58: 'GLU', 60: 'ARG', 61: 'LEU', 64: 'LEU' };

  // Camera: looking across the DNA with its axis vertical, so the two domains sit top and bottom.
  var FRONT = [-0.104, 0.12, -0.987];
  var UP = [0.005, 0.993, 0.12];

  // Chain D and E also hold water molecules in the file, so the DNA is selected by residue range.
  var DNA = [{ auth_asym_id: 'D', beg_auth_seq_id: 1, end_auth_seq_id: 19 },
             { auth_asym_id: 'E', beg_auth_seq_id: 20, end_auth_seq_id: 38 }];
  var PROTEIN = [{ auth_asym_id: 'A', beg_auth_seq_id: 8, end_auth_seq_id: 64 },
                 { auth_asym_id: 'B', beg_auth_seq_id: 8, end_auth_seq_id: 64 }];

  function residues(chain, numbers) {
    return numbers.map(function (n) { return { auth_asym_id: chain, auth_seq_id: n }; });
  }

  var VIEWS = [
    { key: 'overview', label: 'Whole complex',
      caption: 'Two Sak5 DNA-binding domains (purple and orange) bound to double-stranded DNA, with four Cd²⁺ ions (green).',
      show: [], focus: null },
    { key: 'metal1', label: 'Metal site, domain 1',
      caption: 'The two Cd²⁺ ions in the purple domain. Side chains with an atom within 3.2 Å of an ion are drawn as sticks.',
      show: [['A', 'metal']], focus: { selector: residues('A', RESIDUES.metal.A), radius: 15 } },
    { key: 'metal2', label: 'Metal site, domain 2',
      caption: 'The two Cd²⁺ ions in the orange domain. Side chains with an atom within 3.2 Å of an ion are drawn as sticks.',
      show: [['B', 'metal']], focus: { selector: residues('B', RESIDUES.metal.B), radius: 15 } },
    { key: 'dna1', label: 'DNA contacts, domain 1',
      caption: 'Where the purple domain meets the DNA. Residues with an atom within 3.5 Å of the DNA are drawn as sticks.',
      show: [['A', 'dna']], focus: { selector: residues('A', [15, 17, 18, 20, 23]), radius: 18 } },
    { key: 'dna2', label: 'DNA contacts, domain 2',
      caption: 'Where the orange domain meets the DNA. Residues with an atom within 3.5 Å of the DNA are drawn as sticks.',
      show: [['B', 'dna']], focus: { selector: residues('B', [15, 17, 18, 20]), radius: 18 } },
    { key: 'dimer', label: 'Dimer interface',
      caption: 'Where the two domains meet each other. Residues with an atom within 4 Å of the other domain are drawn as sticks.',
      show: [['A', 'dimer'], ['B', 'dimer']],
      focus: { selector: [{ auth_asym_id: 'A', beg_auth_seq_id: 50, end_auth_seq_id: 64 },
                          { auth_asym_id: 'B', beg_auth_seq_id: 50, end_auth_seq_id: 64 }], radius: 19 } }
  ];

  var state = { view: 'overview', surface: false, labels: false, dnaCartoon: false };
  var viewer, plugin, lib;
  var measuring = false, firstPick = null, tourTimer = null;
  var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var HINT = 'Hover over an atom to identify it. Drag to rotate, scroll to zoom, right-drag to move.';

  var $ = function (id) { return document.getElementById(id); };

  function colorHeteroatoms(representation) {
    ['N', 'O', 'P', 'S'].forEach(function (element) {
      representation.color({ selector: { type_symbol: element }, color: COLOR[element] });
    });
    return representation;
  }

  // Describe one view as a MolViewSpec tree.
  function buildScene(view) {
    var builder = lib.extensions.mvs.MVSData.createBuilder();
    builder.canvas({ background_color: COLOR.background });
    builder.transition({ duration_ms: reducedMotion ? 0 : 900 });
    var structure = builder.download({ url: STRUCTURE_URL }).parse({ format: 'pdb' }).modelStructure({});

    ['A', 'B'].forEach(function (chain) {
      var protein = structure.component({ selector: { auth_asym_id: chain, beg_auth_seq_id: 8, end_auth_seq_id: 64 } });
      protein.representation({ type: 'cartoon' }).color({ color: COLOR[chain] });
      if (state.surface) {
        protein.representation({ type: 'surface' }).color({ color: COLOR[chain] }).opacity({ opacity: 0.3 });
      }
    });

    var dna = structure.component({ selector: DNA });
    if (state.dnaCartoon) {
      dna.representation({ type: 'cartoon' }).color({ color: COLOR.dna });
    } else {
      colorHeteroatoms(dna.representation({ type: 'ball_and_stick' }).color({ color: COLOR.dna }));
    }

    structure.component({ selector: { type_symbol: 'CD' } })
      .representation({ type: 'spacefill', size_factor: 0.6 }).color({ color: COLOR.metal });

    view.show.forEach(function (pair) {
      var chain = pair[0], numbers = RESIDUES[pair[1]][chain];
      colorHeteroatoms(structure.component({ selector: residues(chain, numbers) })
        .representation({ type: 'ball_and_stick' }).color({ color: COLOR[chain] }));
      if (state.labels) {
        numbers.forEach(function (n) {
          structure.component({ selector: { auth_asym_id: chain, auth_seq_id: n } }).label({ text: NAMES[n] + ' ' + n });
        });
      }
    });

    var target = view.focus
      ? structure.component({ selector: view.focus.selector })
      : structure.component({ selector: PROTEIN.concat(DNA) });
    target.focus({ direction: FRONT, up: UP, radius: view.focus ? view.focus.radius : null, radius_factor: 1.05 });

    return JSON.stringify(builder.getState());
  }

  function currentView() {
    return VIEWS.filter(function (v) { return v.key === state.view; })[0];
  }

  // keepCamera is used when only a display option changed, so the student's own orientation stays.
  function render(keepCamera) {
    var view = currentView();
    firstPick = null;
    $('measurement').textContent = '';   // loading a scene removes the drawn measurements
    $('caption').textContent = view.caption;
    Array.prototype.forEach.call(document.querySelectorAll('#views button'), function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.view === view.key));
    });
    return viewer.loadMvsData(buildScene(view), 'mvsj', { keepCamera: !!keepCamera });
  }

  function setView(key) {
    state.view = key;
    return render(false);
  }

  // ---- hover readout -------------------------------------------------------------------------

  function describe(loci) {
    var SE = lib.structure.StructureElement, props = lib.structure.StructureProperties;
    if (!SE.Loci.is(loci) || SE.Loci.isEmpty(loci)) return null;
    var location = SE.Loci.getFirstLocation(loci);
    if (!location) return null;
    var residue = props.atom.auth_comp_id(location), number = props.residue.auth_seq_id(location);
    var chain = props.chain.auth_asym_id(location);
    var text = residue + ' ' + number + ', chain ' + chain;
    if (SE.Loci.size(loci) === 1) {
      text += ', atom ' + props.atom.auth_atom_id(location) + ' (' + props.atom.type_symbol(location) + ')';
    }
    return text;
  }

  function center(loci) {
    return lib.structure.StructureElement.Loci.getBoundary(loci).sphere.center;
  }

  function onHover(event) {
    if (measuring) return;   // the readout line carries the measuring prompts
    var text = describe(event.current.loci);
    if (text) $('readout').innerHTML = '<b>' + text + '</b>';
  }

  // ---- distance measurement ------------------------------------------------------------------

  function onClick(event) {
    if (!measuring) return;
    var loci = event.current.loci, text = describe(loci);
    if (!text) { firstPick = null; $('readout').textContent = 'Measure: click the first atom.'; return; }
    if (!firstPick) {
      firstPick = { loci: loci, text: text };
      $('readout').innerHTML = 'Measure: first atom <b>' + text + '</b>. Now click the second atom.';
      return;
    }
    var a = center(firstPick.loci), b = center(loci);
    var distance = Math.sqrt(Math.pow(a[0] - b[0], 2) + Math.pow(a[1] - b[1], 2) + Math.pow(a[2] - b[2], 2));
    plugin.managers.structure.measurement.addDistance(firstPick.loci, loci);
    $('measurement').textContent = 'Distance from ' + firstPick.text + ' to ' + text + ': ' + distance.toFixed(2) + ' Å';
    $('readout').textContent = 'Measure: click the first atom of another pair, or turn Measure off.';
    firstPick = null;
  }

  function setMeasuring(on) {
    measuring = on;
    firstPick = null;
    $('btn-measure').setAttribute('aria-pressed', String(on));
    $('readout').textContent = on ? 'Measure: click the first atom.' : HINT;
  }

  // ---- spin and tour -------------------------------------------------------------------------

  function setSpin(on) {
    plugin.canvas3d.setProps({ trackball: { animate: on
      ? { name: 'spin', params: { speed: 0.12 } }
      : { name: 'off', params: {} } } });
  }

  function setTour(on) {
    $('btn-tour').setAttribute('aria-pressed', String(on));
    $('btn-tour').textContent = on ? 'Stop tour' : 'Play tour';
    clearInterval(tourTimer);
    if (!on) return;
    var index = 0;
    setView(VIEWS[0].key);
    tourTimer = setInterval(function () {
      index = (index + 1) % VIEWS.length;
      setView(VIEWS[index].key);
    }, 7000);
  }

  // ---- start up ------------------------------------------------------------------------------

  function buildControls() {
    VIEWS.forEach(function (view, i) {
      var button = document.createElement('button');
      button.type = 'button';
      button.dataset.view = view.key;
      button.innerHTML = '<kbd>' + (i + 1) + '</kbd>' + view.label;
      button.addEventListener('click', function () { setTour(false); setView(view.key); });
      $('views').appendChild(button);
    });
    [['opt-surface', 'surface'], ['opt-labels', 'labels'], ['opt-dna-cartoon', 'dnaCartoon']].forEach(function (pair) {
      $(pair[0]).addEventListener('change', function (e) { state[pair[1]] = e.target.checked; render(true); });
    });
    $('opt-spin').addEventListener('change', function (e) { setSpin(e.target.checked); });
    $('btn-measure').addEventListener('click', function () { setMeasuring(!measuring); });
    // Reloading the current scene is the simplest way to drop the measurements; the camera stays put.
    $('btn-clear').addEventListener('click', function () { render(true).then(function () { setMeasuring(measuring); }); });
    $('readout').textContent = HINT;
    $('btn-tour').addEventListener('click', function () { setTour($('btn-tour').getAttribute('aria-pressed') !== 'true'); });
    document.addEventListener('keydown', function (e) {
      if (e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey || e.altKey) return;
      var n = parseInt(e.key, 10);
      if (n >= 1 && n <= VIEWS.length) { setTour(false); setView(VIEWS[n - 1].key); }
    });
  }

  function fail(error) {
    console.error(error);
    $('loading').classList.remove('hidden');
    $('loading').innerHTML = '<span>This viewer needs WebGL, which is not available in this browser. ' +
      '<a href="Quiz5_Sak5Gal4_1D66.html">Open the standard viewer instead.</a></span>';
  }

  window.molstar.Viewer.create('app', {
    layoutIsExpanded: false, layoutShowControls: false, layoutShowRemoteState: false,
    layoutShowSequence: false, layoutShowLog: false, layoutShowLeftPanel: false,
    viewportShowExpand: false, viewportShowSelectionMode: false, viewportShowAnimation: false,
    viewportShowControls: false, viewportShowSettings: false, viewportShowTrajectoryControls: false,
    viewportShowReset: false, viewportShowScreenshotControls: false, viewportShowToggleFullscreen: false,
    viewportFocusBehavior: 'disabled', viewportBackgroundColor: COLOR.background
  }).then(function (created) {
    viewer = created;
    plugin = viewer.plugin;
    lib = window.molstar.lib;
    window.sak5Viewer = viewer;
    // Identify single atoms on hover, as the course's viewing instructions describe.
    plugin.managers.interactivity.setProps({ granularity: 'element' });
    plugin.canvas3d.setProps({ camera: { helper: { axes: { name: 'off', params: {} } } } });
    viewer.subscribe(plugin.behaviors.interaction.hover, onHover);
    viewer.subscribe(plugin.behaviors.interaction.click, onClick);
    buildControls();
    return render(false);
  }).then(function () {
    $('loading').classList.add('hidden');
  }).catch(fail);
})();
