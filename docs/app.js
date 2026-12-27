(function () {
  "use strict";
  var NAMES = ["With mask", "Without mask", "Worn incorrectly"], VARS = ["--with", "--without", "--wrong"];
  var SAMPLES = [["crowd", "Crowd in winter coats"], ["crossing", "Travellers at a crossing"], ["rain", "Three people in the rain"], ["indoor", "Man in a shopping centre"]];
  var $ = function (id) { return document.getElementById(id); };
  var css = function (v) { return getComputedStyle(document.documentElement).getPropertyValue(v).trim(); };
  var pct = function (v) { return v == null ? "–" : (100 * v).toFixed(1) + "%"; };
  var state = { thr: 0.4, split: "test", data: null, frame: null, boxes: null, ms: 0, stream: null, job: 0 };

  /* ---------- live demo ---------- */
  var view = $("view"), g = view.getContext("2d");
  function status(t) { if ($("status").textContent !== t) $("status").textContent = t; }

  function draw() {
    if (!state.frame) return;
    var f = state.frame, W = f.width, k = Math.max(1, 1200 / W);
    view.width = Math.round(W * k); view.height = Math.round(f.height * k);
    g.drawImage(f, 0, 0, view.width, view.height);
    var shown = (state.boxes || []).filter(function (b) { return b.conf >= state.thr; }), counts = [0, 0, 0];
    var u = view.width / 1200;
    g.font = "600 " + 20 * u + "px 'Plus Jakarta Sans', sans-serif";
    g.textBaseline = "middle";
    shown.forEach(function (b) {
      counts[b.cls]++;
      g.strokeStyle = css(VARS[b.cls]); g.lineWidth = 4 * u;
      g.strokeRect(b.x1 * k, b.y1 * k, (b.x2 - b.x1) * k, (b.y2 - b.y1) * k);
    });
    shown.forEach(function (b) { // labels on top of every box; short ones in crowds
      var t = (shown.length > 6 ? "" : NAMES[b.cls] + " ") + Math.round(100 * b.conf) + "%";
      var w = g.measureText(t).width + 26 * u, h = 28 * u;
      var x = Math.min(b.x1 * k, view.width - w), y = Math.max(0, b.y1 * k - h);
      g.fillStyle = "rgba(12,10,13,.85)"; g.fillRect(x, y, w, h);
      g.fillStyle = css(VARS[b.cls]); g.fillRect(x, y, 6 * u, h);
      g.fillStyle = "#fff"; g.fillText(t, x + 15 * u, y + h / 2);
    });
    $("counts").innerHTML = NAMES.map(function (n, i) {
      return '<div class="count"><i class="sw" style="background:var(' + VARS[i] + ')"></i>' + n + "<b>" + (state.boxes ? counts[i] : "–") + "</b></div>";
    }).join("");
    if (state.boxes) {
      $("speed").textContent = "Last detection took " + Math.round(state.ms) + " ms on your device's CPU.";
      if (!state.stream) status(shown.length + (shown.length === 1 ? " face found" : " faces found"));
    }
  }

  function snapshot(src, w, h) {
    var c = document.createElement("canvas"), s = Math.min(1, 1280 / Math.max(w, h));
    c.width = Math.round(w * s); c.height = Math.round(h * s);
    c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
    return c;
  }
  function failed(e) { console.error(e); status("The model could not be loaded. Check your connection and pick a photo to retry."); }

  async function showImage(url) {
    var job = ++state.job, im = new Image();
    im.src = url;
    try { await im.decode(); } catch (e) { if (job === state.job) status("This image could not be opened. Try a JPG or PNG."); return; }
    if (job !== state.job) return;
    state.frame = snapshot(im, im.naturalWidth, im.naturalHeight); state.boxes = null;
    draw(); status("Loading the model (about 25 MB the first time)…");
    try {
      await Detector.load();
      if (job !== state.job) return;
      status("Looking for faces…");
      await new Promise(function (r) { setTimeout(r, 30); });
      var res = await Detector.detect(state.frame, state.frame.width, state.frame.height);
      if (job !== state.job) return;
      state.boxes = res.boxes; state.ms = res.ms; draw();
    } catch (e) { if (job === state.job) failed(e); }
  }

  function stopCam() {
    if (state.stream) state.stream.getTracks().forEach(function (t) { t.stop(); });
    state.stream = null; $("cam").textContent = "Start webcam";
  }
  async function startCam() {
    var job = ++state.job, stream;
    press(null);
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 } } }); }
    catch (e) { status("No webcam access. Allow the camera in your browser, or pick a photo."); return; }
    if (job !== state.job) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
    state.stream = stream; $("cam").textContent = "Stop webcam";
    var v = document.createElement("video");
    v.muted = true; v.playsInline = true; v.srcObject = stream;
    try {
      await v.play();
      status("Loading the model…");
      await Detector.load();
      while (job === state.job && state.stream) {
        var f = snapshot(v, v.videoWidth, v.videoHeight), res = await Detector.detect(f, f.width, f.height);
        if (job !== state.job || !state.stream) break;
        state.frame = f; state.boxes = res.boxes; state.ms = res.ms;
        draw(); status("Live from your webcam");
        await new Promise(requestAnimationFrame);
      }
    } catch (e) { if (job === state.job) { stopCam(); failed(e); } }
  }
  function press(btn) { $("thumbs").querySelectorAll("button").forEach(function (b) { b.setAttribute("aria-pressed", b === btn); }); }

  SAMPLES.forEach(function (s) {
    var b = document.createElement("button");
    b.type = "button"; b.setAttribute("aria-label", s[1]);
    b.innerHTML = '<img src="samples/' + s[0] + '.png" alt="">';
    b.onclick = function () { stopCam(); press(b); showImage("samples/" + s[0] + ".png"); };
    $("thumbs").appendChild(b);
  });
  $("file").onchange = function () {
    if (!this.files[0]) return;
    var url = URL.createObjectURL(this.files[0]);
    this.value = ""; stopCam(); press(null);
    showImage(url).finally(function () { URL.revokeObjectURL(url); });
  };
  $("cam").onclick = function () { if (state.stream) { state.job++; stopCam(); status("Webcam stopped"); } else startCam(); };

  /* ---------- charts ---------- */
  function tip(box) {
    var t = box.querySelector(".tip") || box.appendChild(Object.assign(document.createElement("div"), { className: "tip", hidden: true }));
    return {
      show: function (html, x, y) { t.innerHTML = html; t.hidden = false; t.style.left = Math.max(0, Math.min(x + 12, box.clientWidth - t.offsetWidth)) + "px"; t.style.top = y + "px"; },
      hide: function () { t.hidden = true; }
    };
  }
  function svg(box, h, label) {
    box.querySelectorAll("svg").forEach(function (s) { s.remove(); });
    return d3.select(box).insert("svg", ":first-child").attr("viewBox", "0 0 " + box.clientWidth + " " + h).attr("height", h).attr("role", "img").attr("aria-label", label);
  }

  function bars(id, rows, max, label) {
    var box = $(id), W = box.clientWidth, row = 48, L = 122, R = 128, x = d3.scaleLinear([0, max], [0, Math.max(20, W - L - R)]);
    var s = svg(box, rows.length * row, label), t = tip(box);
    rows.forEach(function (r, i) {
      var y = i * row, e = s.append("g");
      e.append("text").attr("class", "val").attr("x", 0).attr("y", y + 28).text(r.name);
      e.append("rect").attr("x", L).attr("y", y + 12).attr("width", x(max)).attr("height", 22).attr("rx", 4).style("fill", "var(--grid)");
      if (r.v) e.append("rect").attr("x", L).attr("y", y + 12).attr("width", Math.max(3, x(r.v))).attr("height", 22).attr("rx", 4).style("fill", "var(" + r.color + ")");
      e.append("text").attr("class", "val").attr("x", L + x(max) + 10).attr("y", y + 28).text(r.text);
      e.append("rect").attr("width", W).attr("height", row).attr("y", y).attr("fill", "transparent")
        .on("pointermove", function (ev) { t.show(r.tip, d3.pointer(ev, box)[0], y - 4); }).on("pointerleave", t.hide);
    });
  }

  var SERIES = [["precision", "Precision", "--fg"], ["recall", "Recall", "--axis2"]];
  function lines(rows, cur) {
    var box = $("line"), W = box.clientWidth, H = 270, m = { t: 12, r: 14, b: 42, l: 46 };
    var x = d3.scaleLinear([0.05, 0.9], [m.l, W - m.r]), y = d3.scaleLinear([0, 1], [H - m.b, m.t]);
    var s = svg(box, H, "Precision and recall at each confidence threshold"), t = tip(box);
    s.append("g").attr("class", "gridline").attr("transform", "translate(" + m.l + ",0)").call(d3.axisLeft(y).ticks(5).tickSize(-(W - m.l - m.r)).tickFormat(d3.format(".0%")));
    s.append("g").attr("transform", "translate(0," + (H - m.b) + ")").call(d3.axisBottom(x).tickValues([0.1, 0.3, 0.5, 0.7, 0.9]).tickFormat(d3.format(".0%")));
    s.append("text").attr("x", (m.l + W - m.r) / 2).attr("y", H - 4).attr("text-anchor", "middle").text("Confidence threshold");
    s.append("line").attr("x1", x(cur.threshold)).attr("x2", x(cur.threshold)).attr("y1", m.t).attr("y2", H - m.b).style("stroke", "var(--muted)").attr("stroke-dasharray", "4 4");
    SERIES.forEach(function (q) {
      s.append("path").attr("fill", "none").style("stroke", "var(" + q[2] + ")").attr("stroke-width", 2.5)
        .attr("d", d3.line(function (r) { return x(r.threshold); }, function (r) { return y(r.all[q[0]]); })(rows));
      s.append("circle").attr("cx", x(cur.threshold)).attr("cy", y(cur.all[q[0]])).attr("r", 5.5).style("fill", "var(" + q[2] + ")").style("stroke", "var(--panel)").attr("stroke-width", 2);
    });
    var near = function (ev) { var v = x.invert(d3.pointer(ev, s.node())[0]); return d3.least(rows, function (r) { return Math.abs(r.threshold - v); }); };
    s.append("rect").attr("x", m.l).attr("y", m.t).attr("width", W - m.l - m.r).attr("height", H - m.t - m.b).attr("fill", "transparent").style("cursor", "pointer")
      .on("pointermove", function (ev) {
        var r = near(ev);
        t.show("<b>Threshold " + Math.round(100 * r.threshold) + "%</b><br>Precision " + pct(r.all.precision) + "<br>Recall " + pct(r.all.recall), x(r.threshold), m.t + 90);
      }).on("pointerleave", t.hide).on("click", function (ev) { setThr(near(ev).threshold); });
  }

  function render() {
    document.querySelectorAll("[data-thr]").forEach(function (e) { e.textContent = Math.round(100 * state.thr) + "%"; });
    $("thr1").value = $("thr2").value = state.thr;
    if (!state.data) return;
    var D = state.data, rows = D.thresholds[state.split], off = D.official[state.split];
    var cur = rows.find(function (r) { return Math.abs(r.threshold - state.thr) < 0.001; }), a = cur.all;
    $("splitNote").textContent = state.split === "test"
      ? D.dataset.test.images + " photos kept aside and never used in training."
      : D.dataset.val.images + " photos used to pick the best version of the model during training, so these results can be slightly optimistic.";
    $("kpis").innerHTML = [
      ["Faces found correctly", a.tp + " of " + a.faces, "right label and position"],
      ["Precision", pct(a.precision), a.detections - a.tp + " of " + a.detections + " detections were wrong"],
      ["Recall", pct(a.recall), a.faces - a.tp + " faces missed or mislabelled"],
      ["mAP50", off.map50.toFixed(3), "average over the 3 classes, all thresholds"]
    ].map(function (k) { return '<div class="card"><span class="muted">' + k[0] + '</span><span class="num">' + k[1] + '</span><span class="muted">' + k[2] + "</span></div>"; }).join("");
    var C = cur.confusion;
    $("cm").innerHTML = '<table class="cm"><thead><tr><th></th>' + NAMES.concat("Not found").map(function (n) { return '<th scope="col">' + n + "</th>"; }).join("") + "</tr></thead><tbody>" +
      C.map(function (r, i) {
        return '<tr><th scope="row">' + (i < 3 ? NAMES[i] : "No labelled face") + "</th>" + r.map(function (v, j) {
          return i === 3 && j === 3 ? "<td class=nil>–</td>" : '<td class="' + (v === 0 ? "nil" : i === j ? "good" : "bad") + '">' + v + "</td>";
        }).join("") + "</tr>";
      }).join("") + "</tbody></table>";
    $("lineLegend").innerHTML = SERIES.map(function (q) { return '<span><i class="sw" style="background:var(' + q[2] + ')"></i>' + q[1] + "</span>"; }).join("");
    lines(rows, cur);
    bars("recall", cur.classes.map(function (c, i) {
      return { name: NAMES[i], v: c.recall, color: VARS[i], text: Math.round(100 * c.recall) + "% (" + c.tp + "/" + c.faces + ")", tip: "<b>" + NAMES[i] + "</b><br>" + c.tp + " of " + c.faces + " faces found<br>Precision " + pct(c.precision) };
    }), 1, "Share of faces found for each class");
    var tot = NAMES.map(function (_, i) { return d3.sum(Object.values(D.dataset), function (q) { return q.faces[i]; }); }), all = d3.sum(tot);
    bars("data", NAMES.map(function (n, i) {
      return { name: n, v: tot[i], color: VARS[i], text: tot[i].toLocaleString("en") + " (" + Math.round(100 * tot[i] / all) + "%)", tip: "<b>" + n + "</b><br>Training " + D.dataset.train.faces[i] + "<br>Validation " + D.dataset.val.faces[i] + "<br>Test " + D.dataset.test.faces[i] };
    }), d3.max(tot), "Labelled faces per class");
    $("table").innerHTML = "<table><thead><tr>" + ["Threshold", "Detections", "Correct", "Wrong", "Missed or mislabelled", "Precision", "Recall", "F1"].map(function (h) { return '<th scope="col">' + h + "</th>"; }).join("") + "</tr></thead><tbody>" +
      rows.map(function (r) {
        var q = r.all;
        return "<tr" + (r === cur ? ' class="on"' : "") + "><td>" + [Math.round(100 * r.threshold) + "%", q.detections, q.tp, q.detections - q.tp, q.faces - q.tp, pct(q.precision), pct(q.recall), q.f1.toFixed(3)].join("</td><td>") + "</td></tr>";
      }).join("") + "</tbody></table>";
  }
  function setThr(v) { state.thr = Math.round(v * 20) / 20; render(); draw(); }
  $("thr1").oninput = $("thr2").oninput = function () { setThr(+this.value); };
  $("split").onchange = function () { state.split = this.value; render(); };
  var timer;
  addEventListener("resize", function () { clearTimeout(timer); timer = setTimeout(render, 120); });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", draw);

  render();
  fetch("data/dashboard.json").then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
    state.data = d;
    var a = d.thresholds.test.find(function (r) { return r.threshold === 0.4; }).all, o = d.official.test;
    $("lede").innerHTML = "A YOLOv8 model that finds faces and checks whether each one is wearing a mask. On <b>" + d.dataset.test.images + "</b> photos it had never seen, it correctly labelled <b>" + a.tp + " of " + a.faces + "</b> faces. Try it below on a sample, your own photo or your webcam.";
    $("official").innerHTML = "<b>Official scores.</b> The Ultralytics evaluation on the test set gives precision " + o.precision.toFixed(3) + ", recall " + o.recall.toFixed(3) + ", mAP50 " + o.map50.toFixed(3) + " and mAP50-95 " + o.map50_95.toFixed(3) + ". These average the three classes equally, so the rare “worn incorrectly” class pulls recall down.";
    render();
  }).catch(function (e) { console.error(e); $("kpis").innerHTML = '<div class="card">The results could not be loaded. Reload the page to try again.</div>'; });

  var saver = navigator.connection && navigator.connection.saveData;
  if (saver) status("Pick a photo to load the model (about 25 MB)"); else $("thumbs").firstChild.click();
})();
