/* YOLOv8 in the browser: letterbox, run the ONNX model, decode, non-maximum suppression.
   Mirrors the Ultralytics Python defaults (640 px input, grey padding, IoU 0.7). */
(function () {
  "use strict";
  var SIZE = 640, MIN_CONF = 0.05, IOU = 0.7, session = null;
  var pad = document.createElement("canvas");
  pad.width = pad.height = SIZE;
  var ctx = pad.getContext("2d", { willReadFrequently: true });

  function load() {
    if (!session) {
      ort.env.wasm.wasmPaths = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/";
      session = ort.InferenceSession.create("model/best.onnx", { executionProviders: ["wasm"] });
      session.catch(function () { session = null; }); // allow a retry after a network error
    }
    return session;
  }

  function iou(a, b) {
    var w = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1), h = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
    if (w <= 0 || h <= 0) return 0;
    var i = w * h;
    return i / ((a.x2 - a.x1) * (a.y2 - a.y1) + (b.x2 - b.x1) * (b.y2 - b.y1) - i);
  }

  /* Returns every detection above 5%, most confident first; callers filter by their own threshold. */
  async function detect(source, w, h) {
    var s = await load(), t0 = performance.now();
    var r = Math.min(SIZE / w, SIZE / h), nw = Math.round(w * r), nh = Math.round(h * r);
    var dx = Math.round((SIZE - nw) / 2 - 0.1), dy = Math.round((SIZE - nh) / 2 - 0.1);
    ctx.fillStyle = "rgb(114,114,114)";
    ctx.fillRect(0, 0, SIZE, SIZE);
    ctx.drawImage(source, dx, dy, nw, nh);
    var px = ctx.getImageData(0, 0, SIZE, SIZE).data, n = SIZE * SIZE, input = new Float32Array(3 * n);
    for (var i = 0; i < n; i++) {
      input[i] = px[4 * i] / 255;
      input[n + i] = px[4 * i + 1] / 255;
      input[2 * n + i] = px[4 * i + 2] / 255;
    }
    var out = (await s.run({ images: new ort.Tensor("float32", input, [1, 3, SIZE, SIZE]) })).output0;
    var d = out.data, m = out.dims[2], found = [];
    for (var k = 0; k < m; k++) {
      var cls = 0, conf = d[4 * m + k];
      for (var c = 1; c < 3; c++) if (d[(4 + c) * m + k] > conf) { conf = d[(4 + c) * m + k]; cls = c; }
      if (conf < MIN_CONF) continue;
      var cx = d[k], cy = d[m + k], bw = d[2 * m + k] / 2, bh = d[3 * m + k] / 2;
      found.push({
        cls: cls, conf: conf,
        x1: Math.max(0, (cx - bw - dx) / r), y1: Math.max(0, (cy - bh - dy) / r),
        x2: Math.min(w, (cx + bw - dx) / r), y2: Math.min(h, (cy + bh - dy) / r)
      });
    }
    found.sort(function (a, b) { return b.conf - a.conf; });
    var keep = [];
    found.forEach(function (b) {
      if (keep.every(function (q) { return q.cls !== b.cls || iou(q, b) <= IOU; })) keep.push(b);
    });
    return { boxes: keep, ms: performance.now() - t0 };
  }

  window.Detector = { load: load, detect: detect };
})();
