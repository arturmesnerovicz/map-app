'use strict';

// All distances are measured in output pixels, regardless of the preview zoom.
const MapGeometry = (() => {
  const FAR = 600;
  const lightness = (r, g, b) => .2126 * r + .7152 * g + .0722 * b;

  function pixelDifference(rgba, a, b) {
    if (rgba[a + 3] < 32 || rgba[b + 3] < 32) {
      return Math.abs(rgba[a + 3] - rgba[b + 3]);
    }
    return Math.max(
      Math.abs(rgba[a] - rgba[b]),
      Math.abs(rgba[a + 1] - rgba[b + 1]),
      Math.abs(rgba[a + 2] - rgba[b + 2])
    );
  }

  function foreground({ rgba, width, height, bounds }, mode, threshold) {
    const { left, top, right, bottom } = bounds;
    const bg = [0, 0, 0];
    let transparent = 0;
    let samples = 0;
    // Sample the image itself, excluding the editor's transparent padding.
    function sample(x, y) {
      const pixel = (y * width + x) * 4;
      if (rgba[pixel + 3] < 32) transparent++;
      else for (let c = 0; c < 3; c++) bg[c] += rgba[pixel + c];
      samples++;
    }
    for (let x = left; x < right; x++) {
      sample(x, top);
      sample(x, bottom - 1);
    }
    for (let y = top; y < bottom; y++) {
      sample(left, y);
      sample(right - 1, y);
    }
    const opaque = Math.max(1, samples - transparent);
    for (let c = 0; c < 3; c++) bg[c] /= opaque;

    const alphaBackground = transparent > samples * .12;
    const cutoff = Math.max(3, Math.round((255 - threshold) * .55));
    const occupied = new Uint8Array(width * height);
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        const index = y * width + x;
        const pixel = index * 4;
        if (rgba[pixel + 3] < 32) continue;
        if (mode === 'alpha' || (alphaBackground && (mode === 'auto' || mode === 'lines'))) {
          occupied[index] = 1;
        } else if (mode === 'dark' || mode === 'light') {
          const luminance = lightness(rgba[pixel], rgba[pixel + 1], rgba[pixel + 2]);
          occupied[index] = mode === 'dark' ? luminance < threshold : luminance > threshold;
        } else {
          const difference = Math.max(
            Math.abs(rgba[pixel] - bg[0]),
            Math.abs(rgba[pixel + 1] - bg[1]),
            Math.abs(rgba[pixel + 2] - bg[2])
          );
          occupied[index] = difference >= cutoff;
        }
      }
    }
    return occupied;
  }

  function forEachLine(width, height, visit) {
    for (let y = 0; y < height; y++) visit(y * width, 1, width, y, true);
    for (let x = 0; x < width; x++) visit(x, width, height, x, false);
  }

  function fillNarrowGaps(ink, width, height, limit) {
    const closed = ink.slice();
    forEachLine(width, height, (start, stride, length) => {
      let lastOccupied = -1;
      for (let i = 0; i < length; i++) {
        if (!ink[start + i * stride]) continue;
        if (lastOccupied >= 0 && i - lastOccupied > 1 && i - lastOccupied <= limit + 1) {
          for (let j = lastOccupied + 1; j < i; j++) closed[start + j * stride] = 1;
        }
        lastOccupied = i;
      }
    });
    return closed;
  }

  function fillClosedShapes(ink, width, height) {
    const occupied = new Uint8Array(ink.length).fill(1);
    const queue = new Int32Array(ink.length);
    let read = 0;
    let write = 0;
    function enqueue(index) {
      if (ink[index] || !occupied[index]) return;
      occupied[index] = 0;
      queue[write++] = index;
    }
    for (let x = 0; x < width; x++) {
      enqueue(x);
      enqueue((height - 1) * width + x);
    }
    for (let y = 1; y < height - 1; y++) {
      enqueue(y * width);
      enqueue(y * width + width - 1);
    }
    while (read < write) {
      const index = queue[read++];
      const x = index % width;
      if (x > 0) enqueue(index - 1);
      if (x < width - 1) enqueue(index + 1);
      if (index >= width) enqueue(index - width);
      if (index < ink.length - width) enqueue(index + width);
    }
    return occupied;
  }

  // Two sweeps propagate distance to the nearest marked pixel in tenths of a pixel.
  function propagate(distance, width, height) {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (!distance[i]) continue;
        let nearest = distance[i];
        if (x > 0) nearest = Math.min(nearest, distance[i - 1] + 10);
        if (y > 0) {
          nearest = Math.min(nearest, distance[i - width] + 10);
          if (x > 0) nearest = Math.min(nearest, distance[i - width - 1] + 14);
          if (x < width - 1) nearest = Math.min(nearest, distance[i - width + 1] + 14);
        }
        distance[i] = nearest;
      }
    }
    for (let y = height - 1; y >= 0; y--) {
      for (let x = width - 1; x >= 0; x--) {
        const i = y * width + x;
        if (!distance[i]) continue;
        let nearest = distance[i];
        if (x < width - 1) nearest = Math.min(nearest, distance[i + 1] + 10);
        if (y < height - 1) {
          nearest = Math.min(nearest, distance[i + width] + 10);
          if (x > 0) nearest = Math.min(nearest, distance[i + width - 1] + 14);
          if (x < width - 1) nearest = Math.min(nearest, distance[i + width + 1] + 14);
        }
        distance[i] = nearest;
      }
    }
    return distance;
  }

  function segment(fixed, from, to, horizontal) {
    return horizontal ? 'M' + from + ' ' + fixed + 'H' + to : 'M' + fixed + ' ' + from + 'V' + to;
  }

  function traceOutside(mask, width, height) {
    const segments = [];
    function scan(lines, length, step, stride, horizontal) {
      for (let line = 0; line <= lines; line++) {
        let first = -1;
        for (let i = 0; i <= length; i++) {
          const index = line * step + i * stride;
          const after = i < length && line < lines ? mask[index] : 0;
          const before = i < length && line > 0 ? mask[index - step] : 0;
          if (after !== before) {
            if (first < 0) first = i;
          } else if (first >= 0) {
            segments.push(segment(line, first, i, horizontal));
            first = -1;
          }
        }
      }
    }
    scan(height, width, width, 1, true);
    scan(width, height, 1, width, false);
    return segments.join('');
  }

  function buildSilhouette(raster, mode, threshold) {
    const { width, height } = raster;
    const ink = foreground(raster, mode, threshold);
    const strokeLimit = Math.max(4, Math.min(14, Math.round(Math.min(width, height) * .01)));
    const closed = mode === 'lines' ? fillClosedShapes(ink, width, height) :
      fillNarrowGaps(ink, width, height, strokeLimit);
    const outerDistance = new Uint16Array(closed.length);
    for (let i = 0; i < closed.length; i++) if (closed[i]) outerDistance[i] = FAR;
    return {
      ink, closed, strokeLimit, mode, width, height,
      outer: traceOutside(closed, width, height),
      distance: propagate(outerDistance, width, height)
    };
  }

  function buildDivisions(raster, silhouette, contrast) {
    const { rgba, width, height } = raster;
    const { closed, ink, mode, strokeLimit, distance } = silhouette;
    const divisionDistance = new Uint16Array(closed.length).fill(FAR);
    const horizontal = new Map();
    const vertical = new Map();
    function mark(start, stride, position, fixed, row) {
      const pixel = start + (position - 1) * stride;
      divisionDistance[pixel] = 0;
      divisionDistance[pixel + stride] = 0;
      const lines = row ? vertical : horizontal;
      if (!lines.has(position)) lines.set(position, []);
      lines.get(position).push(fixed);
    }
    forEachLine(width, height, (start, stride, length, fixed, row) => {
      let first = 0;
      let edge = 0;
      let weight = 0;
      function flush() {
        if (weight) mark(start, stride, Math.round(edge / weight), fixed, row);
        weight = 0;
        edge = 0;
      }
      for (let i = 1; i < length; i++) {
        const a = start + (i - 1) * stride;
        const b = a + stride;
        if (!closed[a] || !closed[b] || (mode === 'lines' && Math.min(distance[a], distance[b]) < 30)) {
          flush();
          continue;
        }
        const change = ink[a] !== ink[b] ? 255 : pixelDifference(rgba, a * 4, b * 4);
        if (change < contrast) continue;
        // Collapse the two edges of a narrow source stroke onto one line.
        if (weight && i - first > strokeLimit) flush();
        if (!weight) first = i;
        edge += i * change;
        weight += change;
      }
      flush();
    });
    const segments = [];
    function emit(lines, row) {
      for (const [fixed, positions] of lines) {
        let from = positions[0];
        let last = from;
        for (const p of positions) {
          if (p > last + 1) {
            segments.push(segment(fixed, from, last + 1, row));
            from = p;
          }
          last = p;
        }
        segments.push(segment(fixed, from, last + 1, row));
      }
    }
    emit(horizontal, true);
    emit(vertical, false);
    return {
      path: segments.join(''),
      distance: segments.length ? propagate(divisionDistance, width, height) : null
    };
  }

  function buildDots(silhouette, divisions, settings) {
    const { width, height, distance } = silhouette;
    const { spacing, radius, variation, inset, innerInset, outlineWidth } = settings;
    const points = [];
    for (let y = spacing / 2; y < height; y += spacing) {
      for (let x = spacing / 2; x < width; x += spacing) {
        const index = Math.floor(y) * width + Math.floor(x);
        if (!distance[index]) continue;
        const noise = Math.abs((Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1);
        const r = Math.round(Math.max(.5, radius * (1 - variation / 100 * noise)) * 100) / 100;
        if (distance[index] < 10 * (r + inset + outlineWidth / 2 + .5)) continue;
        if (divisions?.distance && divisions.distance[index] < 10 * (r + innerInset + outlineWidth / 2)) continue;
        points.push(x, y, r);
      }
    }
    return points;
  }

  return { buildSilhouette, buildDivisions, buildDots };
})();
