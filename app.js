'use strict';

const $ = id => document.getElementById(id);
const settingIds = [
  'mask', 'threshold', 'spacing', 'radius', 'variation', 'inset', 'dotColor',
  'opacity', 'outlineWidth', 'outlineColor', 'background', 'transparent', 'width',
  'height', 'detectDivisions', 'divisionContrast', 'innerInset'
];
const rangeIds = [
  'threshold', 'spacing', 'radius', 'variation', 'inset', 'opacity',
  'outlineWidth', 'divisionContrast', 'innerInset', 'markerSize'
];
function inputValue(id) {
  return $(id).type === 'checkbox' ? $(id).checked : $(id).value;
}
const defaults = Object.fromEntries(settingIds.map(id => [id, inputValue(id)]));
const canvas = $('preview');
const preview = canvas.getContext('2d');
const buffer = document.createElement('canvas');
const drawing = buffer.getContext('2d');
const maskCanvas = document.createElement('canvas');
const maskContext = maskCanvas.getContext('2d', { willReadFrequently: true });
const demo = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">' +
  '<path fill="black" d="M80 167 169 95 250 112 300 62 389 85 462 42 530 94 638 104 724 164 693 239 750 292 696 339 663 416 588 438 548 515 478 549 423 511 350 520 305 464 235 454 196 395 119 383 97 323 48 279 71 222Z"/></svg>';

let source = '';
let image;
let pendingLoad = 0;
let markers = [];
let selected = -1;
let adding = false;
let dragging = false;
let frame = 0;
let raster;
let silhouette;
let divisions;
let points;
let silhouetteKey;
let divisionKey;
let pointsKey;
let scene;

function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'
  })[c]);
}

function dimensions(id) {
  return Math.max(100, Math.min(3000, Math.round(Number($(id).value) || Number(defaults[id]))));
}

function svgPath(marker, width, height) {
  const x = marker.x * width;
  const y = marker.y * height;
  const size = marker.size;
  return 'M' + (x - size * .7) + ' ' + (y + size * .55) +
    'L' + x + ' ' + (y + size * 1.35) +
    'L' + (x + size * .7) + ' ' + (y + size * .55) + 'Z';
}

function loadSource(src, label, onLoad = () => {}) {
  const sequence = ++pendingLoad;
  const next = new Image();
  next.onload = () => {
    if (sequence !== pendingLoad) return;
    image = next;
    source = src;
    raster = undefined;
    onLoad();
    $('fileName').textContent = label;
    requestRender();
  };
  next.onerror = () => {
    if (sequence === pendingLoad) alert('Não foi possível abrir esta imagem.');
  };
  next.src = src;
}

function projectSettings(settings = defaults) {
  for (const id of settingIds) {
    const input = $(id);
    const value = settings[id] ?? defaults[id];
    if (input.type === 'checkbox') input.checked = Boolean(value);
    else input.value = value;
  }
}

function readSettings() {
  const settings = Object.fromEntries(settingIds.map(id => [id, inputValue(id)]));
  for (const id of rangeIds) if (id in settings) settings[id] = Number(settings[id]);
  settings.width = dimensions('width');
  settings.height = dimensions('height');
  return settings;
}

function readRaster(width, height) {
  maskCanvas.width = width;
  maskCanvas.height = height;
  const scale = .9 * Math.min(width / image.naturalWidth, height / image.naturalHeight);
  const w = Math.max(1, image.naturalWidth * scale);
  const h = Math.max(1, image.naturalHeight * scale);
  const x = (width - w) / 2;
  const y = (height - h) / 2;
  maskContext.drawImage(image, x, y, w, h);
  return {
    rgba: maskContext.getImageData(0, 0, width, height).data,
    width, height,
    bounds: { left: Math.ceil(x), top: Math.ceil(y), right: Math.ceil(x + w), bottom: Math.ceil(y + h) }
  };
}

function prepareScene() {
  const settings = readSettings();
  const { width, height, mask, threshold, detectDivisions, divisionContrast } = settings;
  const nextSilhouetteKey = [mask, threshold].join('/');
  const nextDivisionKey = [detectDivisions, divisionContrast].join('/');
  const nextPointsKey = [
    settings.spacing, settings.radius, settings.variation, settings.inset,
    settings.innerInset, settings.outlineWidth
  ].join('/');
  if (!raster || raster.width !== width || raster.height !== height) {
    raster = readRaster(width, height);
    silhouetteKey = undefined;
  }
  if (silhouetteKey !== nextSilhouetteKey) {
    silhouette = MapGeometry.buildSilhouette(raster, mask, threshold);
    silhouette.path = new Path2D(silhouette.outer);
    silhouetteKey = nextSilhouetteKey;
    divisionKey = undefined;
  }
  if (divisionKey !== nextDivisionKey) {
    divisions = detectDivisions ? MapGeometry.buildDivisions(raster, silhouette, divisionContrast) : null;
    if (divisions) divisions.stroke = new Path2D(divisions.path);
    divisionKey = nextDivisionKey;
    pointsKey = undefined;
  }
  if (pointsKey !== nextPointsKey) {
    points = MapGeometry.buildDots(silhouette, divisions, settings);
    pointsKey = nextPointsKey;
  }
  return { settings, silhouette, divisions, points };
}

function paintScene({ settings, silhouette, divisions, points }) {
  const { width, height, transparent, background, outlineWidth, outlineColor, dotColor, opacity } = settings;
  if (buffer.width !== width || buffer.height !== height) {
    buffer.width = width;
    buffer.height = height;
  } else {
    drawing.clearRect(0, 0, width, height);
  }
  if (!transparent) {
    drawing.fillStyle = background;
    drawing.fillRect(0, 0, width, height);
  }
  if (outlineWidth) {
    drawing.strokeStyle = outlineColor;
    drawing.lineWidth = outlineWidth;
    drawing.lineCap = 'round';
    drawing.stroke(silhouette.path);
    if (divisions) drawing.stroke(divisions.stroke);
  }
  drawing.fillStyle = dotColor;
  drawing.globalAlpha = opacity / 100;
  const combined = 2 * settings.radius <= settings.spacing;
  if (combined) drawing.beginPath();
  for (let i = 0; i < points.length; i += 3) {
    const x = points[i];
    const y = points[i + 1];
    const radius = points[i + 2];
    if (!combined) drawing.beginPath();
    drawing.moveTo(x + radius, y);
    drawing.arc(x, y, radius, 0, 2 * Math.PI);
    if (!combined) drawing.fill();
  }
  if (combined) drawing.fill();
  drawing.globalAlpha = 1;

  for (const m of markers) {
    const pin = new Path2D(svgPath(m, width, height));
    drawing.fillStyle = m.color;
    drawing.strokeStyle = '#98a39e';
    drawing.lineJoin = 'miter';
    drawing.lineCap = 'butt';
    drawing.lineWidth = 2;
    drawing.fill(pin);
    drawing.stroke(pin);
    drawing.beginPath();
    drawing.arc(m.x * width, m.y * height, m.size, 0, 2 * Math.PI);
    drawing.lineWidth = 3;
    drawing.fill();
    drawing.stroke();
  }
}

function render() {
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
  if (!image) return;
  scene = prepareScene();
  paintScene(scene);
  const { width, height } = scene.settings;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  preview.globalCompositeOperation = 'copy';
  preview.drawImage(buffer, 0, 0);
  preview.globalCompositeOperation = 'source-over';
  $('status').textContent = width + ' × ' + height + ' px · ' + markers.length + ' cliente(s)';
}

function requestRender() {
  for (const id of rangeIds) {
    const unit = ['variation', 'opacity'].includes(id) ? '%' :
      ['threshold', 'divisionContrast'].includes(id) ? '' : ' px';
    $(id + 'Out').textContent = $(id).value + unit;
  }
  $('divisionContrast').disabled = !$('detectDivisions').checked;
  $('innerInset').disabled = !$('detectDivisions').checked;
  if (!frame) frame = requestAnimationFrame(render);
}

function serializeSvg({ settings, silhouette, divisions, points }) {
  const { width, height, transparent, background, outlineWidth, outlineColor, dotColor, opacity } = settings;
  const parts = ['<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height +
    '" viewBox="0 0 ' + width + ' ' + height + '">'];
  if (!transparent) parts.push('<rect width="100%" height="100%" fill="' + background + '"/>');
  if (outlineWidth) {
    const stroke = '" fill="none" stroke="' + outlineColor + '" stroke-width="' +
      outlineWidth + '" stroke-linecap="round"/>';
    parts.push('<path d="' + silhouette.outer + stroke);
    if (divisions?.path) parts.push('<path d="' + divisions.path + stroke);
  }
  parts.push('<g fill="' + dotColor + '" fill-opacity="' + opacity / 100 + '">');
  for (let i = 0; i < points.length; i += 3) {
    parts.push('<circle cx="' + points[i] + '" cy="' + points[i + 1] + '" r="' + points[i + 2] + '"/>');
  }
  parts.push('</g>');
  for (const m of markers) {
    const title = escapeXml(m.name + (m.description ? ' — ' + m.description : ''));
    parts.push('<g fill="' + m.color + '" stroke="#98a39e"><title>' + title + '</title>' +
      '<path d="' + svgPath(m, width, height) + '" stroke-width="2"/>' +
      '<circle cx="' + m.x * width + '" cy="' + m.y * height + '" r="' + m.size +
      '" stroke-width="3"/></g>');
  }
  parts.push('</svg>');
  return parts.join('');
}

function refreshList() {
  const list = $('markerList');
  list.replaceChildren();
  markers.forEach((m, i) => {
    const button = document.createElement('button');
    button.textContent = (i === selected ? '● ' : '○ ') + (m.name || 'Cliente sem nome');
    button.onclick = () => select(i);
    list.appendChild(button);
  });
}

function select(index) {
  selected = index;
  const marker = markers[index];
  $('markerEditor').hidden = !marker;
  if (marker) {
    $('markerName').value = marker.name;
    $('markerDescription').value = marker.description;
    $('markerColor').value = marker.color;
    $('markerSize').value = marker.size;
  }
  refreshList();
  requestRender();
}

function setAdding(value) {
  adding = value;
  $('addMarker').textContent = value ? 'Clique no mapa para posicionar' : '＋ Adicionar cliente';
}

function position(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
    y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height))
  };
}

canvas.onpointerdown = event => {
  if (!image) return;
  const p = position(event);
  const index = markers.findLastIndex(m => Math.hypot(
    (m.x - p.x) * canvas.width, (m.y - p.y) * canvas.height
  ) < m.size * 1.6);
  if (index >= 0) {
    select(index);
    dragging = true;
    canvas.setPointerCapture(event.pointerId);
  } else if (adding) {
    markers.push({ ...p, name: 'Novo cliente', description: '', color: '#ffffff', size: 12 });
    setAdding(false);
    select(markers.length - 1);
  } else {
    select(-1);
  }
};
canvas.onpointermove = event => {
  if (!dragging || selected < 0) return;
  Object.assign(markers[selected], position(event));
  requestRender();
};
canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = () => { dragging = false; };
$('addMarker').onclick = () => setAdding(!adding);
for (const suffix of ['Name', 'Description', 'Color', 'Size']) {
  const control = $('marker' + suffix);
  control.oninput = () => {
    if (selected < 0) return;
    markers[selected][suffix.toLowerCase()] = suffix === 'Size' ? Number(control.value) : control.value;
    if (suffix === 'Name') refreshList();
    requestRender();
  };
}
$('deleteMarker').onclick = () => {
  if (selected < 0) return;
  markers.splice(selected, 1);
  select(-1);
};
settingIds.forEach(id => $(id).addEventListener('input', requestRender));
$('mapFile').onchange = event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => loadSource(reader.result, file.name);
  reader.onerror = () => alert('Não foi possível ler esta imagem.');
  reader.readAsDataURL(file);
};

function download(blob, name) {
  if (!blob) return;
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$('exportSvg').onclick = () => {
  if (!image) return;
  if (frame) render();
  download(new Blob([serializeSvg(scene)], { type: 'image/svg+xml' }), 'mapa-clientes.svg');
};
$('exportPng').onclick = () => {
  if (!image) return;
  if (frame) render();
  buffer.toBlob(blob => download(blob, 'mapa-clientes.png'), 'image/png');
};
$('saveProject').onclick = () => {
  if (!source) return;
  const settings = Object.fromEntries(settingIds.map(id => [id, inputValue(id)]));
  const project = JSON.stringify({ version: 1, source, settings, markers }, null, 2);
  download(new Blob([project], { type: 'application/json' }), 'projeto-mapa.json');
};
$('openProject').onclick = () => $('projectFile').click();
$('projectFile').onchange = async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    const project = JSON.parse(await file.text());
    if (project.version !== 1 || !/^data:image\/(?:svg\+xml|png|jpeg|webp)[;,]/i.test(project.source) ||
        !Array.isArray(project.markers) || !project.settings || typeof project.settings !== 'object') {
      throw Error('Formato inválido');
    }
    const restored = project.markers.map(marker => {
      if (typeof marker?.x !== 'number' || typeof marker?.y !== 'number' ||
          !Number.isFinite(marker.x) || !Number.isFinite(marker.y) ||
          !/^#[0-9a-f]{6}$/i.test(marker.color)) throw Error('Marcador inválido');
      return {
        x: marker.x, y: marker.y, color: marker.color,
        name: String(marker.name ?? ''), description: String(marker.description ?? ''),
        size: Math.max(5, Math.min(30, Number(marker.size) || 12))
      };
    });
    loadSource(project.source, 'Projeto: ' + file.name, () => {
      projectSettings(project.settings);
      markers = restored;
      setAdding(false);
      select(-1);
    });
  } catch {
    alert('Arquivo de projeto inválido ou incompatível.');
  }
};
$('reset').onclick = () => {
  if (!confirm('Restaurar as configurações e remover os clientes?')) return;
  projectSettings();
  markers = [];
  setAdding(false);
  select(-1);
};
loadSource('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(demo), 'Mapa de exemplo carregado');
