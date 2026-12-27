"""
Measure the trained model and write the JSON files used by the web dashboard (docs/).

Usage (after src/prepare_dataset.py has built the YOLO dataset):
    python src/build_dashboard_data.py --dataset dataset

Writes docs/data/dashboard.json:
    dataset     images and labelled faces per split and class
    official    Ultralytics val() metrics for the val and test splits
    thresholds  precision / recall / F1 and a confusion matrix per confidence threshold
"""
import argparse
import json
import tempfile
from pathlib import Path

import cv2
import numpy as np
from ultralytics import YOLO

ROOT = Path(__file__).resolve().parents[1]
CLASSES = ["with_mask", "without_mask", "mask_weared_incorrect"]
THRESHOLDS = [round(0.05 * i, 2) for i in range(1, 19)]  # 0.05 ... 0.90
IOU_MATCH = 0.5


def read_labels(img_path: Path, w: int, h: int):
    """Ground truth of one image as (classes, xyxy boxes)."""
    txt = img_path.parents[2] / "labels" / img_path.parent.name / f"{img_path.stem}.txt"
    rows = [list(map(float, l.split())) for l in txt.read_text().splitlines() if l.strip()]
    a = np.array(rows, float).reshape(-1, 5)
    c, bw, bh = a[:, 1:3] * [w, h], a[:, 3] * w, a[:, 4] * h
    boxes = np.stack([c[:, 0] - bw / 2, c[:, 1] - bh / 2, c[:, 0] + bw / 2, c[:, 1] + bh / 2], 1)
    return a[:, 0].astype(int), boxes


def iou_matrix(a, b):
    lt = np.maximum(a[:, None, :2], b[None, :, :2])
    rb = np.minimum(a[:, None, 2:], b[None, :, 2:])
    inter = np.clip(rb - lt, 0, None).prod(2)
    area = lambda x: (x[:, 2:] - x[:, :2]).prod(1)
    return inter / (area(a)[:, None] + area(b)[None] - inter + 1e-9)


def greedy_match(iou, allowed):
    """Match predictions (rows, sorted by confidence) to at most one truth box each."""
    free, pairs = np.ones(iou.shape[1], bool), []
    for p in range(iou.shape[0]):
        score = np.where(free & allowed[p], iou[p], 0)
        if score.size and score.max() >= IOU_MATCH:
            t = int(score.argmax())
            free[t] = False
            pairs.append((p, t))
    return pairs


def at_threshold(samples, thr):
    n = len(CLASSES)
    tp, pred, truth = np.zeros(n, int), np.zeros(n, int), np.zeros(n, int)
    cm = np.zeros((n + 1, n + 1), int)  # rows: truth, columns: prediction, last: background
    for gt_cls, gt_box, p_cls, p_box, p_conf in samples:
        k = p_conf >= thr
        pc, iou = p_cls[k], iou_matrix(p_box[k], gt_box)
        truth += np.bincount(gt_cls, minlength=n)
        pred += np.bincount(pc, minlength=n)
        for p, _ in greedy_match(iou, pc[:, None] == gt_cls[None]):
            tp[pc[p]] += 1
        pairs = greedy_match(iou, np.ones_like(iou, bool))
        for p, t in pairs:
            cm[gt_cls[t], pc[p]] += 1
        for p in set(range(len(pc))) - {p for p, _ in pairs}:
            cm[n, pc[p]] += 1
        for t in set(range(len(gt_cls))) - {t for _, t in pairs}:
            cm[gt_cls[t], n] += 1

    def prf(t, p, g):
        pr, rc = (t / p if p else None), (t / g if g else None)
        f1 = 2 * t / (p + g) if p + g else None
        return {"tp": int(t), "detections": int(p), "faces": int(g),
                **{k: None if v is None else round(float(v), 4)
                   for k, v in (("precision", pr), ("recall", rc), ("f1", f1))}}

    return {"threshold": thr, "all": prf(tp.sum(), pred.sum(), truth.sum()),
            "classes": [prf(*x) for x in zip(tp, pred, truth)], "confusion": cm.tolist()}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dataset", required=True, help="folder written by prepare_dataset.py")
    ap.add_argument("--model", default=str(ROOT / "models" / "best.pt"))
    ap.add_argument("--out", default=str(ROOT / "docs" / "data" / "dashboard.json"))
    args = ap.parse_args()
    data, model = Path(args.dataset), YOLO(args.model)
    out = {"classes": CLASSES, "iou_match": IOU_MATCH, "dataset": {}, "official": {}, "thresholds": {}}

    for split in ("train", "val", "test"):
        counts, images = np.zeros(len(CLASSES), int), sorted((data / "images" / split).glob("*.png"))
        for img in images:
            txt = data / "labels" / split / f"{img.stem}.txt"
            for line in txt.read_text().splitlines():
                counts[int(line.split()[0])] += 1
        out["dataset"][split] = {"images": len(images), "faces": counts.tolist()}

    for split in ("val", "test"):
        with tempfile.TemporaryDirectory() as tmp:
            m = model.val(data=str(data / "data.yaml"), split=split, plots=False, verbose=False,
                          workers=0, project=tmp, name=split).box
        out["official"][split] = {
            "precision": round(float(m.mp), 4), "recall": round(float(m.mr), 4),
            "map50": round(float(m.map50), 4), "map50_95": round(float(m.map), 4),
            "class_map50": {CLASSES[c]: round(float(v), 4) for c, v in zip(m.ap_class_index, m.ap50)}}
        samples = []
        for path in sorted((data / "images" / split).glob("*.png")):
            img = cv2.imread(str(path))
            b = model.predict(img, conf=THRESHOLDS[0], verbose=False)[0].boxes.cpu().numpy()
            order = np.argsort(-b.conf)
            samples.append((*read_labels(path, img.shape[1], img.shape[0]),
                            b.cls[order].astype(int), b.xyxy[order], b.conf[order]))
        out["thresholds"][split] = [at_threshold(samples, t) for t in THRESHOLDS]

    dest = Path(args.out)
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(out, separators=(",", ":")), encoding="utf-8")
    print("Wrote", dest)


if __name__ == "__main__":
    main()
