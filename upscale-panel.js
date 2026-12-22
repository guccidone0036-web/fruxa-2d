const imageInput = document.getElementById('imageInput');
const fileNameDisplay = document.getElementById('fileName');
const resolutionSelect = document.getElementById('resolutionSelect');
const sharpenSelect = document.getElementById('sharpenSelect');
const upscaleBtn = document.getElementById('upscaleBtn');
const btnText = document.getElementById('btnText');
const statusBox = document.getElementById('statusBox');
const statusText = document.getElementById('statusText');
const previewContainer = document.getElementById('previewContainer');
const beforeImg = document.getElementById('beforeImg');
const afterImg = document.getElementById('afterImg');
const downloadBtn = document.getElementById('downloadBtn');
const addToLayerBtn = document.getElementById('addToLayerBtn');
const downloadText = document.getElementById('downloadText');
const resetBtn = document.getElementById('resetBtn');
const canvas = document.getElementById('processCanvas');
const ctx = canvas.getContext('2d', { willReadFrequently: true });

// Zoom & Slider Elements
const compareViewport = document.getElementById('compareViewport');
const zoomStage = document.getElementById('zoomStage');
const sliderLine = document.getElementById('sliderLine');
const zoomInBtn = document.getElementById('zoomInBtn');
const zoomOutBtn = document.getElementById('zoomOutBtn');
const zoomResetBtn = document.getElementById('zoomResetBtn');
const zoomLevelText = document.getElementById('zoomLevelText');

let loadedImage = null;
let originalDataUrl = null;
let originalFileName = 'upscaled_image';
let finalBlobUrl = null;

// Zoom & Pan State
let scale = 1;
let panX = 0;
let panY = 0;
let isPanning = false;
let isSliding = false;
let startX = 0;
let startY = 0;
let sliderPercent = 50;

function updateTransform() {
  zoomStage.style.transform = `translate(${panX}px, ${panY}px) scale(${scale})`;
  zoomLevelText.textContent = `Zoom: ${Math.round(scale * 100)}%`;
  updateClipPath();
}

function updateClipPath() {
  // Adjust clip-path relative to zoom and pan so slider line stays accurate
  const rect = compareViewport.getBoundingClientRect();
  const sliderPx = (sliderPercent / 100) * rect.width;
  const stageLeft = (rect.width - rect.width * scale) / 2 + panX;
  const relX = (sliderPx - stageLeft) / scale;
  const clampedPercent = Math.max(0, Math.min(100, (relX / rect.width) * 100));
  beforeImg.style.clipPath = `inset(0 ${100 - clampedPercent}% 0 0)`;
}

function resetZoomAndSlider() {
  scale = 1;
  panX = 0;
  panY = 0;
  sliderPercent = 50;
  sliderLine.style.left = '50%';
  updateTransform();
}

zoomInBtn.addEventListener('click', () => {
  scale = Math.min(6, scale + 0.5);
  updateTransform();
});

zoomOutBtn.addEventListener('click', () => {
  scale = Math.max(1, scale - 0.5);
  if (scale === 1) { panX = 0; panY = 0; }
  updateTransform();
});

zoomResetBtn.addEventListener('click', resetZoomAndSlider);

// Slider Dragging
sliderLine.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  isSliding = true;
  sliderLine.setPointerCapture(e.pointerId);
});

sliderLine.addEventListener('pointermove', (e) => {
  if (!isSliding) return;
  const rect = compareViewport.getBoundingClientRect();
  const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
  sliderPercent = (x / rect.width) * 100;
  sliderLine.style.left = `${sliderPercent}%`;
  updateClipPath();
});

sliderLine.addEventListener('pointerup', () => { isSliding = false; });

// Viewport Panning when Zoomed In
compareViewport.addEventListener('pointerdown', (e) => {
  if (scale <= 1) return;
  isPanning = true;
  startX = e.clientX - panX;
  startY = e.clientY - panY;
  compareViewport.setPointerCapture(e.pointerId);
});

compareViewport.addEventListener('pointermove', (e) => {
  if (!isPanning) return;
  panX = e.clientX - startX;
  panY = e.clientY - startY;
  updateTransform();
});

compareViewport.addEventListener('pointerup', () => { isPanning = false; });

// Mouse Wheel Zoom
compareViewport.addEventListener('wheel', (e) => {
  e.preventDefault();
  const delta = e.deltaY < 0 ? 0.3 : -0.3;
  scale = Math.max(1, Math.min(6, scale + delta));
  if (scale === 1) { panX = 0; panY = 0; }
  updateTransform();
}, { passive: false });

// Update button labels when resolution changes
resolutionSelect.addEventListener('change', () => {
  const label = resolutionSelect.value === '7680' ? '8K' : resolutionSelect.value === '3840' ? '4K' : '2K';
  btnText.textContent = `Upscale to ${label} HD Now`;
  downloadText.textContent = `Download ${label} PNG Image`;
  document.querySelector('.badge-after').textContent = `${label} Upscaled`;
});

// Handle Image Selection
imageInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;

  fileNameDisplay.textContent = file.name;
  originalFileName = file.name.replace(/\.[^/.]+$/, "");
  statusBox.classList.add('hidden');
  previewContainer.classList.add('hidden');

  const reader = new FileReader();
  reader.onload = (event) => {
    originalDataUrl = event.target.result;
    const img = new Image();
    img.onload = () => {
      loadedImage = img;
    };
    img.src = originalDataUrl;
  };
  reader.readAsDataURL(file);
});

// Apply Convolution Sharpen Filter
function applySharpen(context, width, height, intensity) {
  if (intensity === 'none') return;

  const imgData = context.getImageData(0, 0, width, height);
  const data = imgData.data;
  const copy = new Uint8ClampedArray(data);
  const mix = intensity === 'high' ? 0.45 : 0.22;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const center = copy[idx + c] * 5;
        const neighbors =
          copy[((y - 1) * width + x) * 4 + c] +
          copy[((y + 1) * width + x) * 4 + c] +
          copy[(y * width + (x - 1)) * 4 + c] +
          copy[(y * width + (x + 1)) * 4 + c];

        const sharpened = center - neighbors;
        data[idx + c] = copy[idx + c] * (1 - mix) + sharpened * mix;
      }
    }
  }
  context.putImageData(imgData, 0, 0);
}

// Upscale Process
upscaleBtn.addEventListener('click', () => {
  if (!loadedImage) {
    alert('Please choose an image file first!');
    return;
  }

  upscaleBtn.disabled = true;
  btnText.textContent = 'Processing Ultra-HD...';

  setTimeout(() => {
    try {
      const targetWidth = parseInt(resolutionSelect.value, 10);
      const aspectRatio = loadedImage.height / loadedImage.width;
      const targetHeight = Math.round(targetWidth * aspectRatio);

      canvas.width = targetWidth;
      canvas.height = targetHeight;

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(loadedImage, 0, 0, targetWidth, targetHeight);

      applySharpen(ctx, targetWidth, targetHeight, sharpenSelect.value);

      // Sharp 2K Preview so Zoom-in shows real crisp detail
      const previewCanvas = document.createElement('canvas');
      const pWidth = Math.min(2000, targetWidth);
      const pHeight = Math.round(pWidth * aspectRatio);
      previewCanvas.width = pWidth;
      previewCanvas.height = pHeight;
      previewCanvas.getContext('2d').drawImage(canvas, 0, 0, pWidth, pHeight);

      beforeImg.src = originalDataUrl;
      afterImg.src = previewCanvas.toDataURL('image/jpeg', 0.95);

      canvas.toBlob((blob) => {
        if (finalBlobUrl) URL.revokeObjectURL(finalBlobUrl);
        finalBlobUrl = URL.createObjectURL(blob);

        const resTag = targetWidth === 7680 ? '8K Ultra-HD' : targetWidth === 3840 ? '4K Ultra-HD' : '2K QHD';
        statusText.textContent = `Ready! Upscaled to ${targetWidth}×${targetHeight} (${resTag})`;
        statusBox.classList.remove('hidden');
        previewContainer.classList.remove('hidden');
        resetZoomAndSlider();

        upscaleBtn.disabled = false;
        const label = targetWidth === 7680 ? '8K' : targetWidth === 3840 ? '4K' : '2K';
        btnText.textContent = `Upscale to ${label} HD Now`;
      }, 'image/png');

    } catch (err) {
      alert('Device memory limit reached for 8K. Try 4K resolution on mobile.');
      upscaleBtn.disabled = false;
      btnText.textContent = 'Upscale to 8K HD Now';
    }
  }, 80);
});

// Download Handler
downloadBtn.addEventListener('click', () => {
  if (!finalBlobUrl) return;
  const link = document.createElement('a');
  const tag = resolutionSelect.value === '7680' ? '8K' : resolutionSelect.value === '3840' ? '4K' : '2K';
  link.download = `${originalFileName}_${tag}_UltraHD.png`;
  link.href = finalBlobUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
});

// Add the upscaled PNG directly to the Fruxa 2D layer.
addToLayerBtn.addEventListener('click', () => {
  if (!canvas.width || !canvas.height) return;
  if (typeof window.parent.fruxaUpscaleAddToLayer !== 'function') {
    alert('Add to Layer is available when opened inside Fruxa 2D.');
    return;
  }
  window.parent.fruxaUpscaleAddToLayer();
});

// Reset Handler
resetBtn.addEventListener('click', () => {
  imageInput.value = '';
  fileNameDisplay.textContent = 'No file chosen';
  loadedImage = null;
  originalDataUrl = null;
  statusBox.classList.add('hidden');
  previewContainer.classList.add('hidden');
  resetZoomAndSlider();
  if (finalBlobUrl) {
    URL.revokeObjectURL(finalBlobUrl);
    finalBlobUrl = null;
  }
});
