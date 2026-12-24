// Shared engine for the Mol* viewer pages.
//
// Each page defines window.MOLVIEW (see the *_molstar.html files) and loads this script. The
// structure file is loaded unmodified: a page only says which atoms to draw, how, in what color,
// and where the camera looks.
//
// window.MOLVIEW = {
//   title:    heading shown in the sidebar
//   pdb:      path of the structure file, or a list of paths when the molecules come as several files
//   fallback: JSmol page to offer when WebGL is not available
//   legend:   [{ color, label, round }]
//   chains:   { A: 'what chain A is' }; added to the hover readout, so parts can be told apart
//             without relying on color. With several files, a list with one such object per file
//   parts:    what to draw. Each part is
//               { select, as: 'cartoon' | 'sticks' | 'spheres' | 'surface' | 'label', color,
//                 in: 1,                         which file it is in, when there are several (default 0)
//                 elements: true | ['N', 'O'],   color those elements by element instead
//                 colors: [[selector, color]],   recolor parts of it
//                 opacity, size, text,           text is for as: 'label'
//                 as: 'mesh', file: 'x.ply',     instead of select: draw a ready-made surface
//                 as: 'distance', from, to,      instead of select: a dashed line between two atoms, with
//                                                its length unless label is false
//                 scenes: ['key'], if: 'toggle', unless: 'toggle' }   when to draw it
//   scenes:   [{ key, label, caption, camera }]  alternative displays; one is always active. The
//             caption says in words what the scene shows: it is the text alternative to the picture
//   cameras:  [{ label, camera }]                viewpoints that leave the display alone
//   toggles:  [{ key, label }]                   checkboxes used by parts' if / unless
//   camera:   starting camera when the first scene has none
// }
// With ?bare in the address the page shows only the 3D view, for another page to embed and drive
// through window.molview: scene(key), and onPick / onHover, which receive { chain, residue, name, text }.
// A camera is { direction, up, focus: selector, radius }  (frame those atoms; add in: 1 for another file)
//          or { position, target, up, fov }  (an exact viewpoint: where the eye is, what it looks at,
//             and the vertical lens angle in degrees of a 4:3 picture).

(function () {
  'use strict';

  var config = window.MOLVIEW;
  var BACKGROUND = '#0b0e14';
  // Jmol's element colors, to match the color key in the course's viewing instructions.
  var ELEMENT = { N: '#3050F8', O: '#FF0D0D', P: '#FF8000', S: '#FFFF30' };
  var REPRESENTATION = { cartoon: 'cartoon', sticks: 'ball_and_stick', spheres: 'spacefill', surface: 'surface' };
  // Touch screens have no hover, so there a tap identifies an atom (a click does too, everywhere).
  var touch = window.matchMedia && window.matchMedia('(hover: none)').matches;
  var HINT = touch
    ? 'Tap an atom to identify it. Drag to rotate, pinch to zoom, drag with two fingers to move.'
    : 'Hover over an atom to identify it. Drag to rotate, scroll to zoom, right-drag to move.';

  var state = { scene: config.scenes[0].key, toggles: {} };
  var viewer, plugin, lib;
  var measuring = false, firstPick = null, tourTimer = null;
  var widening = false;
  var pending = Promise.resolve(), spinning = false;
  // Enhanced rendering costs more graphics power, so it starts off on phones and tablets.
  var enhanced = !touch;
  var FINISH = { metalness: 0, roughness: 0.4, bumpiness: 0 };
  var files = [].concat(config.pdb).map(function (path) { return new URL(path, window.location.href).href; });
  var reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var $ = function (id) { return document.getElementById(id); };

  function element(tag, attributes, html) {
    var node = document.createElement(tag);
    Object.keys(attributes || {}).forEach(function (name) { node.setAttribute(name, attributes[name]); });
    if (html !== undefined) node.innerHTML = html;
    return node;
  }

  // ---- page skeleton ---------------------------------------------------------------------------

  function buildPage() {
    document.title = config.title;
    var legend = (config.legend || []).map(function (item) {
      return '<li><span class="chip' + (item.round ? ' round' : '') + '" style="background:' + item.color + '"></span>' + item.label + '</li>';
    }).join('');
    document.body.innerHTML =
      '<aside id="sidebar">' +
        '<header id="title"><h1></h1><ul id="legend">' + legend + '</ul></header>' +
        '<section><h2 id="h-scenes">Views</h2><nav id="scenes" aria-labelledby="h-scenes"></nav></section>' +
        '<section><h2 id="h-cameras">Viewpoints</h2><nav id="cameras" aria-labelledby="h-cameras"></nav></section>' +
        '<section><h2 id="h-options">Display</h2><div id="options" role="group" aria-labelledby="h-options"></div></section>' +
        '<section><h2 id="h-tools">Tools</h2><div id="tools" role="group" aria-labelledby="h-tools">' +
          '<button type="button" id="btn-measure" aria-pressed="false">Measure distance</button>' +
          '<button type="button" id="btn-clear">Clear measurements</button>' +
          '<button type="button" id="btn-tour" aria-pressed="false">Play tour</button>' +
        '</div></section>' +
      '</aside>' +
      '<main id="stage">' +
        '<div id="app" role="application" tabindex="0" aria-describedby="description caption keys"></div>' +
        '<p id="description" class="sr-only"></p>' +
        '<p id="keys" class="sr-only">Keyboard: arrow keys rotate the structure, plus and minus zoom, Home or R returns to the starting view.</p>' +
        '<div id="loading" role="status"><span class="spinner" aria-hidden="true"></span>Loading structure…</div>' +
        '<footer id="status"><p id="caption" aria-live="polite"></p><p id="readout" aria-live="polite"></p>' +
          '<p id="measurement" aria-live="polite"></p></footer>' +
      '</main>';
    document.querySelector('#title h1').textContent = config.title;
    $('app').setAttribute('aria-label', 'Interactive 3D structure: ' + config.title);
    $('description').textContent = 'Use the buttons and checkboxes before this view to change what is shown. ' +
      'The caption after it describes the current view in words.';
  }

  // ---- scene description -----------------------------------------------------------------------

  function visible(part) {
    if (part.scenes && part.scenes.indexOf(state.scene) < 0) return false;
    if (part.if && !state.toggles[part.if]) return false;
    if (part.unless && state.toggles[part.unless]) return false;
    return true;
  }

  function draw(builder, structures, part) {
    if (part.as === 'mesh') {   // a ready-made surface, drawn exactly as it is in its file
      builder.download({ url: new URL(part.file, window.location.href).href }).parse({ format: 'ply' }).shape({}).color({ color: part.color });
      return;
    }
    if (part.as === 'distance') {
      structures[part.in || 0].primitives({}).distance({ start: part.from, end: part.to, color: part.color, radius: part.size || 0.08,
        dash_length: 0.3, label_template: part.label === false ? '' : '{{distance}}', label_color: '#FFFFFF', label_size: part.text || 1 });
      return;
    }
    var component = structures[part.in || 0].component({ selector: part.select });
    if (part.as === 'label') { component.label({ text: part.text }); return; }
    var parameters = { type: REPRESENTATION[part.as] };
    // A slightly glossy finish and finer geometry; neither changes what is drawn or its color.
    if (enhanced) parameters.custom = { molstar_representation_params: { material: FINISH, quality: 'high' } };
    if (part.size) parameters.size_factor = part.size;
    if (part.as === 'surface' && part.surface) parameters.surface_type = part.surface;
    var representation = component.representation(parameters).color({ color: part.color });
    var elements = part.elements === true ? Object.keys(ELEMENT) : (part.elements || []);
    elements.forEach(function (symbol) {
      representation.color({ selector: { type_symbol: symbol }, color: ELEMENT[symbol] });
    });
    (part.colors || []).forEach(function (pair) { representation.color({ selector: pair[0], color: pair[1] }); });
    if (part.opacity !== undefined) representation.opacity({ opacity: part.opacity });
  }

  // JSmol's lens is far longer than Mol*'s, so depth looks flatter; use JSmol's to keep the same
  // proportions. Those angles are for a 4:3 picture: in a narrower frame, open the lens just enough
  // to still show everything the original picture showed.
  var LENS = 12.26;
  function lens(camera) {
    var app = $('app'), widen = Math.max(1, (4 / 3) * app.clientHeight / (app.clientWidth || 1));
    return 2 * Math.atan(Math.tan((camera.fov || LENS) * Math.PI / 360) * widen) * 180 / Math.PI;
  }

  function aim(builder, structures, camera) {
    if (!camera) return;
    if (camera.position) {
      // Mol* moves a given position by a factor that depends on the lens angle; undo that first.
      var t = camera.target, p = camera.position, k = 2 * Math.sin(lens(camera) * Math.PI / 360);
      builder.camera({ target: t, position: [t[0] + (p[0] - t[0]) * k, t[1] + (p[1] - t[1]) * k, t[2] + (p[2] - t[2]) * k], up: camera.up });
    } else {
      structures[camera.in || 0].component({ selector: camera.focus || 'all' })
        .focus({ direction: camera.direction, up: camera.up, radius: camera.radius || null, radius_factor: 1.05 });
    }
  }

  function buildScene(camera) {
    var builder = lib.extensions.mvs.MVSData.createBuilder();
    builder.canvas({ background_color: BACKGROUND });
    builder.transition({ duration_ms: reducedMotion ? 0 : 900 });
    var structures = files.map(function (url) {
      return builder.download({ url: url }).parse({ format: 'pdb' }).modelStructure({});
    });
    config.parts.filter(visible).forEach(function (part) { draw(builder, structures, part); });
    aim(builder, structures, camera);
    return JSON.stringify(builder.getState());
  }

  function currentScene() {
    return config.scenes.filter(function (s) { return s.key === state.scene; })[0];
  }

  // The caption is the text alternative to the picture, so it also lists the options switched on
  // and, during the tour, the viewpoint being shown.
  function showCaption(viewpoint) {
    var on = (config.toggles || []).filter(function (t) { return state.toggles[t.key]; }).map(function (t) { return t.label; });
    $('caption').textContent = [currentScene().caption || '',
      on.length ? 'Also switched on: ' + on.join('; ') + '.' : '',
      viewpoint ? 'Viewpoint: ' + viewpoint + '.' : ''].filter(Boolean).join(' ');
  }

  // With no camera the student's own orientation is kept.
  function render(camera) {
    var scene = currentScene();
    firstPick = null;
    if (measuring) $('readout').textContent = 'Measure: click the first atom.';
    $('measurement').textContent = '';   // loading a scene removes the drawn measurements
    showCaption();
    Array.prototype.forEach.call(document.querySelectorAll('#scenes button'), function (b) {
      b.setAttribute('aria-pressed', String(b.dataset.scene === scene.key));
    });
    var scene3d = buildScene(camera);
    // One load at a time: a click that arrives while a scene is loading waits its turn, so the
    // last thing clicked is always what ends up on screen.
    pending = pending.then(function () {
      if (camera) plugin.canvas3d.setProps({ camera: { fov: lens(camera) } });
      return viewer.loadMvsData(scene3d, 'mvsj', { keepCamera: !camera, doNotReportErrors: true });
    }).then(function () {
      if (!loaded()) throw new Error('The structure file could not be loaded.');
      if (spinning) setSpin(true);
      applyStyle();
    });
    var result = pending;
    pending = pending.catch(function (error) {
      console.error(error);
      $('readout').textContent = 'This view could not be loaded. Check your connection and reload the page.';
    });
    return result;
  }

  // Lighting and finish only: soft shading in crevices, a second light, thin outlines and a backdrop
  // that fades toward the edges. Loading a scene resets these, so render() applies them again.
  function applyStyle() {
    var plain = { name: 'off', params: {} };
    plugin.canvas3d.setProps({
      renderer: {
        light: enhanced
          ? [{ inclination: 150, azimuth: 320, color: 0xFFFFFF, intensity: 0.6 },    // key light
             { inclination: 60, azimuth: 140, color: 0xCFE0FF, intensity: 0.25 }]    // cool fill from behind
          : [{ inclination: 150, azimuth: 320, color: 0xFFFFFF, intensity: 0.6 }],
        ambientIntensity: enhanced ? 0.45 : 0.4
      },
      // Light fog only: strong fog greys out the far side of a structure and misrepresents its colors.
      cameraFog: { name: 'on', params: { intensity: enhanced ? 8 : 15 } },
      postprocessing: {
        occlusion: { name: 'on', params: {
          samples: 32, radius: 5, bias: 0.8, blurKernelSize: 15, blurDepthBias: 0.5, resolutionScale: 1,
          color: 0x000000, transparentThreshold: 0.4,
          multiScale: enhanced
            ? { name: 'on', params: { levels: [{ radius: 2, bias: 1 }, { radius: 5, bias: 1 }, { radius: 8, bias: 1 }, { radius: 11, bias: 1 }],
                                      nearThreshold: 10, farThreshold: 1500 } }
            : plain } },
        shadow: plain,   // Mol*'s cast shadows leave stripes on ribbons
        outline: enhanced ? { name: 'on', params: { scale: 1, threshold: 0.33, color: 0x05070C, includeTransparent: true } } : plain,
        sharpening: enhanced ? { name: 'on', params: { sharpness: 0.3, denoise: true } } : plain,
        background: { variant: enhanced
          ? { name: 'radialGradient', params: { centerColor: 0x1C2538, edgeColor: 0x05070B, ratio: 0.5, coverage: 'viewport' } }
          : plain }
      }
    });
  }

  function loaded() {
    return plugin.managers.structure.hierarchy.current.structures.length > 0;
  }

  // Mol* draws only what lies within a sphere around the point the camera pivots on, and fills
  // anything it cuts through in flat grey. Its largest sphere is the size of the scene, which is
  // still too small when the pivot is off-center: the far side of a big surface then pokes out of
  // it and gets sliced as the student rotates. Whenever the camera changes, make the sphere reach
  // the furthest point of the scene from the current pivot.
  // This applies to close-up views too: cutting the foreground away there left atoms sliced in half,
  // so a close-up should instead look from a side where nothing stands in the way.
  function showWholeScene() {
    if (widening) return;
    var canvas = plugin.canvas3d, camera = canvas.camera, scene = canvas.boundingSphere;
    var t = camera.state.target, c = scene.center;
    var reach = scene.radius + Math.sqrt(Math.pow(t[0] - c[0], 2) + Math.pow(t[1] - c[1], 2) + Math.pow(t[2] - c[2], 2));
    if (!(reach > 0)) return;   // nothing loaded yet
    widening = true;            // the changes below move the camera, which would call this again
    try {
      if (canvas.props.cameraClipping.far) canvas.setProps({ cameraClipping: { radius: 0, far: false, minNear: 1 } });
      if (camera.state.radius < reach - 0.01 || camera.state.radius > reach + 5) {
        camera.setState({ radius: reach, radiusMax: reach }, 0);
        canvas.requestDraw();
      }
    } finally { widening = false; }
  }

  function setScene(key) {
    state.scene = key;
    return render(currentScene().camera);
  }

  // ---- hover readout ---------------------------------------------------------------------------

  function describe(loci) {
    var SE = lib.structure.StructureElement, props = lib.structure.StructureProperties;
    if (!SE.Loci.is(loci) || SE.Loci.isEmpty(loci)) return null;
    var location = SE.Loci.getFirstLocation(loci);
    if (!location) return null;
    var text = props.atom.auth_comp_id(location) + ' ' + props.residue.auth_seq_id(location) +
      ', chain ' + props.chain.auth_asym_id(location);
    // Say what the chain is, so parts can be told apart without relying on color. With several
    // files two molecules can share a chain letter, so the names are then listed per file.
    var file = files.indexOf(location.unit.model.entryId);
    var names = Array.isArray(config.chains) ? config.chains[file] : config.chains;
    var chainName = names && names[props.chain.auth_asym_id(location)];
    if (chainName) text += ' (' + chainName + ')';
    if (SE.Loci.size(loci) === 1) {
      text += ', atom ' + props.atom.auth_atom_id(location) + ' (' + props.atom.type_symbol(location) + ')';
    }
    return text;
  }

  function identify(loci) {
    var text = describe(loci);
    if (text) { $('readout').textContent = ''; $('readout').appendChild(element('b')).textContent = text; }
  }

  // What an embedding page is told about the atom or residue under the pointer.
  function tell(listener, loci) {
    var text = listener && describe(loci);
    if (!text) return;
    var at = lib.structure.StructureElement.Loci.getFirstLocation(loci), props = lib.structure.StructureProperties;
    listener({ chain: props.chain.auth_asym_id(at), residue: props.residue.auth_seq_id(at), name: props.atom.auth_comp_id(at), text: text });
  }

  function onHover(event) {
    tell(window.molview.onHover, event.current.loci);
    if (!measuring) identify(event.current.loci);   // while measuring, the readout carries the prompts
  }

  // ---- distance measurement --------------------------------------------------------------------

  function center(loci) {
    return lib.structure.StructureElement.Loci.getBoundary(loci).sphere.center;
  }

  // Clicking a ribbon or a surface gives a whole residue. A distance needs one atom, so use the
  // residue's backbone atom (CA in a protein, P in a nucleic acid), as JSmol does, and name it.
  function singleAtom(loci) {
    var SE = lib.structure.StructureElement, props = lib.structure.StructureProperties;
    if (!SE.Loci.is(loci) || SE.Loci.isEmpty(loci) || SE.Loci.size(loci) === 1) return loci;
    var names = [], first = SE.Loci.getFirstLocation(loci);
    var residue = { auth_asym_id: props.chain.auth_asym_id(first), auth_seq_id: props.residue.auth_seq_id(first) };
    SE.Loci.forEachLocation(loci, function (location) {
      if (props.residue.auth_seq_id(location) === residue.auth_seq_id) names.push(props.atom.auth_atom_id(location));
    });
    residue.auth_atom_id = names.indexOf('CA') >= 0 ? 'CA' : names.indexOf('P') >= 0 ? 'P' : names[0];
    var atom = SE.Loci.fromSchema(loci.structure, residue);
    return SE.Loci.firstElement(SE.Loci.isEmpty(atom) ? loci : atom);
  }

  function onClick(event) {
    tell(window.molview.onPick, event.current.loci);
    if (!measuring) { identify(event.current.loci); return; }
    var loci = singleAtom(event.current.loci), text = describe(loci);
    if (!text) {   // empty space: cancels, as the course's viewing instructions describe
      $('readout').textContent = (firstPick ? 'Measurement cancelled. ' : 'Measure: ') + 'Click the first atom.';
      firstPick = null;
      return;
    }
    if (!firstPick) {
      firstPick = { loci: loci, text: text };
      $('readout').textContent = 'Measure: first atom ' + text + '. Now click the second atom.';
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

  // ---- spin and tour ---------------------------------------------------------------------------

  // Loading a scene switches Mol*'s spin off, so render() calls this again afterwards.
  function setSpin(on) {
    spinning = on;
    plugin.canvas3d.setProps({ trackball: { animate: on
      ? { name: 'spin', params: { speed: 0.12, axis: [0, -1, 0] } }
      : { name: 'off', params: {} } } });
  }

  // The tour visits every scene that has its own camera, then every extra viewpoint.
  function tourStops() {
    var stops = config.scenes.filter(function (s) { return s.camera; }).map(function (s) {
      return function () { setScene(s.key); };
    });
    (config.cameras || []).forEach(function (c) {
      stops.push(function () { render(c.camera); showCaption(c.label); });
    });
    return stops;
  }

  function setTour(on) {
    $('btn-tour').setAttribute('aria-pressed', String(on));
    $('btn-tour').textContent = on ? 'Stop tour' : 'Play tour';
    clearInterval(tourTimer);
    if (!on) { showCaption(); return; }
    var stops = tourStops(), index = 0;
    stops[0]();
    tourTimer = setInterval(function () { index = (index + 1) % stops.length; stops[index](); }, 7000);
  }

  // ---- controls --------------------------------------------------------------------------------

  function buildControls() {
    var shortcuts = [];
    if (config.scenes.length > 1) {
      config.scenes.forEach(function (scene) {
        var go = function () { setTour(false); setScene(scene.key); };
        shortcuts.push(go);
        var button = element('button', { type: 'button', 'data-scene': scene.key, 'aria-keyshortcuts': String(shortcuts.length) },
          '<kbd aria-hidden="true">' + shortcuts.length + '</kbd>' + scene.label);
        button.addEventListener('click', go);
        $('scenes').appendChild(button);
      });
    }
    (config.cameras || []).forEach(function (item) {
      var go = function () { setTour(false); render(item.camera); };
      shortcuts.push(go);
      var button = element('button', { type: 'button', 'aria-keyshortcuts': String(shortcuts.length) },
        '<kbd aria-hidden="true">' + shortcuts.length + '</kbd>' + item.label);
      button.addEventListener('click', go);
      $('cameras').appendChild(button);
    });

    (config.toggles || []).forEach(function (toggle) {
      var label = element('label', {}, '<input type="checkbox"> ' + toggle.label);
      label.firstChild.addEventListener('change', function (e) { state.toggles[toggle.key] = e.target.checked; render(null); });
      $('options').appendChild(label);
    });
    var fine = element('label', {}, '<input type="checkbox"' + (enhanced ? ' checked' : '') + '> Enhanced rendering');
    fine.firstChild.addEventListener('change', function (e) { enhanced = e.target.checked; render(null); });
    $('options').appendChild(fine);
    var spin = element('label', {}, '<input type="checkbox"> Spin');
    spin.firstChild.addEventListener('change', function (e) { setSpin(e.target.checked); });
    $('options').appendChild(spin);

    $('btn-measure').addEventListener('click', function () { setMeasuring(!measuring); });
    // Reloading the current scene is the simplest way to drop the measurements; the camera stays put.
    $('btn-clear').addEventListener('click', function () { render(null).then(function () { setMeasuring(measuring); }, function () {}); });
    $('btn-tour').addEventListener('click', function () { setTour($('btn-tour').getAttribute('aria-pressed') !== 'true'); });
    if (tourStops().length < 2) $('btn-tour').hidden = true;
    $('readout').textContent = HINT;
    $('app').addEventListener('keydown', onViewKey);
    // Drop the heading of any group that ended up with nothing in it.
    Array.prototype.forEach.call(document.querySelectorAll('#sidebar section'), function (group) {
      if (!group.querySelector('button:not([hidden]), input')) group.hidden = true;
    });

    document.addEventListener('keydown', function (e) {
      var typing = e.target.tagName === 'TEXTAREA' || (e.target.tagName === 'INPUT' && e.target.type !== 'checkbox');
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (bare) return;   // the embedding page has its own controls
      var n = parseInt(e.key, 10);
      if (n >= 1 && n <= shortcuts.length) shortcuts[n - 1]();
    });
  }

  // ---- keyboard control of the 3D view ----------------------------------------------------------

  function rotated(v, axis, angle) {   // Rodrigues' rotation of v about a unit axis
    var c = Math.cos(angle), s = Math.sin(angle), d = (axis[0] * v[0] + axis[1] * v[1] + axis[2] * v[2]) * (1 - c);
    return [v[0] * c + (axis[1] * v[2] - axis[2] * v[1]) * s + axis[0] * d,
            v[1] * c + (axis[2] * v[0] - axis[0] * v[2]) * s + axis[1] * d,
            v[2] * c + (axis[0] * v[1] - axis[1] * v[0]) * s + axis[2] * d];
  }

  function unit(v) { var n = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) || 1; return [v[0] / n, v[1] / n, v[2] / n]; }

  // Arrow keys turn the structure about the camera's pivot, + and - zoom, Home or R goes back to the start.
  function onViewKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var camera = plugin.canvas3d.camera, st = camera.state, t = st.target;
    var back = [st.position[0] - t[0], st.position[1] - t[1], st.position[2] - t[2]];   // pivot -> camera
    var up = unit(st.up), side = unit([up[1] * back[2] - up[2] * back[1], up[2] * back[0] - up[0] * back[2], up[0] * back[1] - up[1] * back[0]]);
    var step = Math.PI / 12, next = null;
    // To turn the structure right, as dragging right does, the camera swings left; likewise up/down.
    if (e.key === 'ArrowLeft') next = { back: rotated(back, up, step), up: up };
    else if (e.key === 'ArrowRight') next = { back: rotated(back, up, -step), up: up };
    else if (e.key === 'ArrowUp') next = { back: rotated(back, side, step), up: rotated(up, side, step) };
    else if (e.key === 'ArrowDown') next = { back: rotated(back, side, -step), up: rotated(up, side, -step) };
    else if (e.key === '+' || e.key === '=') next = { back: [back[0] * 0.85, back[1] * 0.85, back[2] * 0.85], up: up };
    else if (e.key === '-' || e.key === '_') next = { back: [back[0] / 0.85, back[1] / 0.85, back[2] / 0.85], up: up };
    else if (e.key === 'Home' || e.key === 'r' || e.key === 'R') { e.preventDefault(); render(currentScene().camera || config.camera); return; }
    if (!next) return;
    e.preventDefault();
    // Zoom stops before the camera reaches the pivot, and before the structure shrinks to a dot.
    var distance = Math.sqrt(next.back[0] * next.back[0] + next.back[1] * next.back[1] + next.back[2] * next.back[2]);
    var far = 3 * (plugin.canvas3d.boundingSphere.radius || 50) / Math.tan(plugin.canvas3d.camera.state.fov / 2);
    if (distance < 8 || distance > far) return;
    camera.setState({ position: [t[0] + next.back[0], t[1] + next.back[1], t[2] + next.back[2]], up: next.up }, reducedMotion ? 0 : 120);
    plugin.canvas3d.requestDraw();
  }

  function fail(error) {
    console.error(error);
    $('loading').classList.remove('hidden');
    $('loading').innerHTML = '<span>This viewer could not start. Reload the page to try again; if it still fails, ' +
      'this browser may not support WebGL.' +
      (config.fallback ? ' <a href="' + config.fallback + '">Open the standard viewer instead.</a>' : '') + '</span>';
  }

  // ---- start up --------------------------------------------------------------------------------

  buildPage();
  var bare = /[?&]bare\b/.test(window.location.search);
  if (bare) document.body.classList.add('bare');
  if (!window.molstar) {   // molstar/molstar.js did not download
    fail(new Error('The Mol* library did not load.'));
    return;
  }
  window.molstar.Viewer.create('app', {
    layoutIsExpanded: false, layoutShowControls: false, layoutShowRemoteState: false,
    layoutShowSequence: false, layoutShowLog: false, layoutShowLeftPanel: false,
    viewportShowExpand: false, viewportShowSelectionMode: false, viewportShowAnimation: false,
    viewportShowControls: false, viewportShowSettings: false, viewportShowTrajectoryControls: false,
    viewportShowReset: false, viewportShowScreenshotControls: false, viewportShowToggleFullscreen: false,
    viewportFocusBehavior: 'disabled', viewportBackgroundColor: BACKGROUND
  }).then(function (created) {
    viewer = created;
    plugin = viewer.plugin;
    lib = window.molstar.lib;
    window.molview = { viewer: viewer, render: render, scene: setScene, onPick: null, onHover: null, ready: false };
    // Identify single atoms on hover, as the course's viewing instructions describe.
    plugin.managers.interactivity.setProps({ granularity: 'element' });
    plugin.canvas3d.setProps({ camera: { helper: { axes: { name: 'off', params: {} } } } });
    viewer.subscribe(plugin.canvas3d.camera.stateChanged, showWholeScene);
    // Animated camera moves end without a change notice, so also check after each frame is drawn.
    viewer.subscribe(plugin.canvas3d.didDraw, showWholeScene);
    viewer.subscribe(plugin.behaviors.interaction.hover, onHover);
    viewer.subscribe(plugin.behaviors.interaction.click, onClick);
    buildControls();
    return render(currentScene().camera || config.camera);
  }).then(function () {
    $('loading').classList.add('hidden');
    $('stage').classList.add('ready');
    window.molview.ready = true;
  }).catch(fail);
})();
