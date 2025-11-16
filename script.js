const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");

const statusEl = document.getElementById("status");
const startBtn = document.getElementById("startButton");

let cocoModel;
let lastSpeak = 0;
let walkableRatio = 0;
let cocoPredictions = [];
let lastState = null; // track floor/obstacle state
let knownObjectDetected = false;
let detectedObjectName = null;

// Start camera
async function startCamera() {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true });
    video.srcObject = stream;
    return new Promise(resolve => {
        video.onloadedmetadata = () => {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            resolve();
        };
    });
}

// Load Coco-SSD model
async function loadModels() {
    statusEl.innerText = "Loading Coco-SSD…";
    cocoModel = await cocoSsd.load();
    statusEl.innerText = "Coco-SSD loaded! ✅";
}

// Speak with cooldown
function speak(text) {
    const now = Date.now();
    if (now - lastSpeak < 1500) return;
    lastSpeak = now;
    speechSynthesis.speak(new SpeechSynthesisUtterance(text));
}

// Draw video + predictions
function drawLoop() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    ctx.font = "16px Arial";
    cocoPredictions.forEach(pred => {
        ctx.strokeStyle = "lime";
        ctx.lineWidth = 2;
        ctx.strokeRect(...pred.bbox);
        ctx.fillStyle = "lime";
        ctx.fillText(pred.class, pred.bbox[0], pred.bbox[1] > 20 ? pred.bbox[1]-5 : 10);
    });

    if (walkableRatio > 0.5) {
        statusEl.innerText = "Path Clear ✔";
    } else {
        if (knownObjectDetected) {
            statusEl.innerText = `Object Ahead: ${detectedObjectName} ⚠️`;
        } else {
            statusEl.innerText = "Unknown Object Ahead ❌";
        }
    }

    requestAnimationFrame(drawLoop);
}

// Coco-SSD detection loop
async function cocoLoop() {
    while (true) {
        if(video.readyState === 4) {
            cocoPredictions = await cocoModel.detect(video);

            knownObjectDetected = false;
            detectedObjectName = null;

            cocoPredictions.forEach(pred => {
                const [x, y, w, h] = pred.bbox;
                const cx = x + w/2;
                const cy = y + h/2;

                if(cx > canvas.width*0.25 && cx < canvas.width*0.75 &&
                   cy > canvas.height*0.6 && cy < canvas.height) {
                    knownObjectDetected = true;
                    detectedObjectName = pred.class;
                }
            });
        }
        await new Promise(r => setTimeout(r, 200)); // 5 FPS
    }
}

// Floor detection loop
async function floorLoop() {
    while (true) {
        const w = canvas.width;
        const h = canvas.height;
        let walkable = 0, total = 0;

        ctx.drawImage(video, 0, 0, w, h);
        const imageData = ctx.getImageData(Math.floor(w*0.3), Math.floor(h*0.7), Math.floor(w*0.4), Math.floor(h*0.3));
        const data = imageData.data;

        for (let i=0;i<data.length;i+=4){
            const brightness = (data[i]+data[i+1]+data[i+2])/3;
            if(brightness > 100) walkable++;
            total++;
        }

        walkableRatio = walkable/total;

        if (walkableRatio > 0.5 && lastState !== 'clear') {
            speak("Path clear. Go straight.");
            lastState = 'clear';
        } else if (walkableRatio <= 0.5) {
            if (knownObjectDetected && lastState !== detectedObjectName) {
                speak(`Object ahead: ${detectedObjectName}`);
                lastState = detectedObjectName;
            } else if(!knownObjectDetected && lastState !== 'blocked') {
                speak("Unknown object ahead. Stop.");
                lastState = 'blocked';
            }
        }

        await new Promise(r => setTimeout(r, 100)); // 10 FPS
    }
}

// Start button click
startBtn.addEventListener("click", async () => {
    startBtn.disabled = true;
    startBtn.innerText = "Loading…";
    await tf.setBackend("webgl");
    await startCamera();
    await loadModels();
    speak("Models loaded. Ready to go.");

    drawLoop();
    cocoLoop();
    floorLoop();

    startBtn.style.display = "none";
});
