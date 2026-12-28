😷 I updated my face mask detection project, now has a live web dashboard.

🦠 I created this project when I saw COVID-19 coming back. I wanted to use computer vision to help check that masks are worn correctly.

The model finds each face in a photo or webcam video and puts it in one of three groups: with mask, without mask, or mask worn incorrectly.

What the dashboard shows:

📸 Live detection on a sample photo, your own photo or your webcam
🎚️ A confidence slider that updates the results
📊 Precision, recall and a confusion matrix
📈 A chart that helps choose the best threshold

Results on 42 photos the model had never seen, at a 40% threshold:
✅ 136 of 150 faces found and labelled correctly
🎯 93.8% precision and 90.7% recall

What I learned:
• Good overall numbers can hide a weak class. Only 3% of the labelled faces are masks worn incorrectly, and the model found just 2 of the 4 in the test set.
• The threshold is a choice: a higher one gives fewer false detections but misses more faces.

🔒 The model runs in your browser. Your photos and webcam video are never uploaded.

🛠️ Python, YOLOv8, PyTorch, OpenCV, ONNX Runtime Web, D3.js. Trained on Google Colab with a public Kaggle dataset.

Try it here:
👉 https://benalayarania.github.io/Face-mask-detection/

This is a student project for demonstration, not a safety or medical device. The next step is to collect more examples of badly worn masks.

What would you improve first? 👇

#Python #ComputerVision #YOLOv8 #DeepLearning #OpenCV #MachineLearning #StudentProject
