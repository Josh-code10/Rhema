const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { Model, Recognizer } = require('vosk-koffi');

let model = null;
let rec = null;
const modelPath = path.join(__dirname.replace('app.asar', 'app.asar.unpacked'), 'model');

// Load Vosk offline speech model if available
if (fs.existsSync(modelPath)) {
    try {
        console.log("Loading Vosk Model from:", modelPath);
        model = new Model(modelPath);
        rec = new Recognizer({ model: model, sampleRate: 16000 });
        console.log("Vosk speech recognizer initialized successfully!");
    } catch (err) {
        console.error("Failed to load Vosk model:", err);
    }
} else {
    console.warn("Vosk model not found at 'model/' directory. Running in web-only mode.");
}

function createWindow() {
    const mainWindow = new BrowserWindow({
        width: 1200,
        height: 820,
        title: "Kairos Church Media Software",
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false
        }
    });

    mainWindow.loadFile('index.html');

    // Handle child windows (Projector Popup)
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        return {
            action: 'allow',
            overrideBrowserWindowOptions: {
                width: 1000,
                height: 650,
                autoHideMenuBar: true,
                title: "Kairos - Live Projector Screen",
                webPreferences: {
                    contextIsolation: true,
                    nodeIntegration: false
                }
            }
        };
    });
}

app.whenReady().then(() => {
    createWindow();

    app.on('activate', function () {
        if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
});

app.on('window-all-closed', function () {
    if (process.platform !== 'darwin') {
        // Clean up Vosk resources if initialized
        if (rec) {
            rec.free();
        }
        if (model) {
            model.free();
        }
        app.quit();
    }
});

// IPC Handler to process raw audio stream chunks from frontend
ipcMain.on('audio-chunk', (event, pcmBuffer) => {
    if (!rec) {
        return; // Ignore if model isn't downloaded yet
    }

    try {
        const result = rec.acceptWaveform(pcmBuffer);
        if (result) {
            const finalRes = rec.result();
            if (finalRes.text.trim()) {
                event.reply('speech-text', { text: finalRes.text, isFinal: true });
            }
        } else {
            const partialRes = rec.partialResult();
            if (partialRes.partial.trim()) {
                event.reply('speech-text', { text: partialRes.partial, isFinal: false });
            }
        }
    } catch (err) {
        console.error("Vosk audio compilation error:", err);
    }
});
