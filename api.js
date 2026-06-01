/**
 * VIDQUEUE — API Integration Layer
 * Hỗ trợ: Google Veo (Vertex AI), Fal.ai (Kling), Runway (Gen-3)
 *
 * Mỗi provider có 2 bước:
 *   1. submit()  → gửi job, nhận về operation ID / request ID
 *   2. poll()    → kiểm tra trạng thái cho đến khi xong hoặc lỗi
 */

/* ════════════════════════════════════════════════
   HELPERS
════════════════════════════════════════════════ */

/**
 * Chuyển File object sang base64 string (bỏ prefix data:...)
 */
async function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * Map tên model trong UI → model ID thực tế của từng provider
 */
const MODEL_MAP = {
  'Veo 3-Fast': { provider: 'google', modelId: 'veo-3.0-generate-preview' },
  'Veo 3':      { provider: 'google', modelId: 'veo-3.0-generate-preview' },
  'Veo 2':      { provider: 'google', modelId: 'veo-2.0-generate-001' },
  'Veo 2-Turbo':{ provider: 'google', modelId: 'veo-2.0-generate-001' },
  'Kling 1.6':  { provider: 'fal',    modelId: 'fal-ai/kling-video/v1.6/pro/text-to-video' },
  'Gen-3 Alpha':{ provider: 'runway', modelId: 'gen3a_turbo' },
  'Sora':       { provider: 'unsupported', modelId: '' },
};

/**
 * Map tỉ lệ khung hình UI → giá trị API
 */
const ASPECT_MAP = {
  '16:9': { google: '16:9', fal: '16:9', runway: '1280:768' },
  '9:16': { google: '9:16', fal: '9:16', runway: '768:1280' },
  '1:1':  { google: '1:1',  fal: '1:1',  runway: '1024:1024' },
  '4:3':  { google: '4:3',  fal: '4:3',  runway: '1024:768' },
  '3:4':  { google: '3:4',  fal: '3:4',  runway: '768:1024' },
  '21:9': { google: '16:9', fal: '16:9', runway: '1280:546' }, // fallback
};

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

/* ════════════════════════════════════════════════
   GOOGLE VEO (Vertex AI)
════════════════════════════════════════════════ */

const GOOGLE_BASE = () =>
  `https://us-central1-aiplatform.googleapis.com/v1/projects/${API_CONFIG.GOOGLE.PROJECT_ID}/locations/us-central1/publishers/google/models`;

async function googleHeaders() {
  return {
    'Authorization': `Bearer ${API_CONFIG.GOOGLE.ACCESS_TOKEN}`,
    'Content-Type': 'application/json',
  };
}

/**
 * Gửi yêu cầu tạo video lên Google Veo
 * Trả về: operation name (string) để dùng cho polling
 */
async function googleSubmit(job) {
  const { modelId } = MODEL_MAP[job.model];
  const aspectRatio = ASPECT_MAP[job.ratio]?.google || '16:9';
  const isImageInput = job.type !== 'Văn bản thành video';

  let requestBody;

  if (isImageInput && job.file) {
    const imageB64 = await fileToBase64(job.file);
    const mimeType = job.file.type || 'image/jpeg';
    requestBody = {
      instances: [{
        prompt: job.prompt,
        image: { bytesBase64Encoded: imageB64, mimeType },
      }],
      parameters: {
        aspectRatio,
        sampleCount: job.qty,
        durationSeconds: 8,
        enhancePrompt: true,
      },
    };
  } else {
    requestBody = {
      instances: [{ prompt: job.prompt }],
      parameters: {
        aspectRatio,
        sampleCount: job.qty,
        durationSeconds: 8,
        enhancePrompt: true,
      },
    };
  }

  const endpoint = isImageInput
    ? `${GOOGLE_BASE()}/${modelId}:predictLongRunning`
    : `${GOOGLE_BASE()}/${modelId}:predictLongRunning`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: await googleHeaders(),
    body: JSON.stringify(requestBody),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Google API lỗi ${res.status}: ${err}`);
  }

  const data = await res.json();
  // Trả về operation name, ví dụ: "projects/.../operations/abc123"
  return data.name;
}

/**
 * Polling trạng thái operation của Google
 * Trả về: mảng URL video khi xong
 */
async function googlePoll(operationName, onProgress) {
  const url = `https://us-central1-aiplatform.googleapis.com/v1/${operationName}`;
  const headers = await googleHeaders();
  let retries = 0;

  while (retries < API_CONFIG.MAX_POLL_RETRIES) {
    await sleep(API_CONFIG.POLL_INTERVAL_MS);

    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`Polling lỗi ${res.status}`);

    const data = await res.json();

    if (data.error) throw new Error(`Veo lỗi: ${data.error.message}`);

    if (data.done) {
      // Trích xuất video URLs từ response
      const predictions = data.response?.predictions || [];
      const videos = predictions
        .map(p => p.bytesBase64Encoded
          ? `data:video/mp4;base64,${p.bytesBase64Encoded}`
          : p.gcsUri || p.videoUri || null)
        .filter(Boolean);

      if (videos.length === 0) throw new Error('Không có video nào được trả về');
      return videos;
    }

    // Cập nhật tiến trình dựa trên metadata nếu có
    const progress = data.metadata?.progressPercent || null;
    if (progress !== null && onProgress) onProgress(progress);
    else if (onProgress) onProgress(Math.min(90, retries * (90 / API_CONFIG.MAX_POLL_RETRIES)));

    retries++;
  }

  throw new Error('Hết thời gian chờ (timeout)');
}

/* ════════════════════════════════════════════════
   FAL.AI (Kling và các model khác)
════════════════════════════════════════════════ */

async function falSubmit(job) {
  const { modelId } = MODEL_MAP[job.model];
  const aspectRatio = ASPECT_MAP[job.ratio]?.fal || '16:9';
  const isImageInput = job.type !== 'Văn bản thành video';

  const endpoint = isImageInput
    ? modelId.replace('text-to-video', 'image-to-video')
    : modelId;

  const body = isImageInput && job.file
    ? { prompt: job.prompt, image_url: await fileToDataUrl(job.file), aspect_ratio: aspectRatio, duration: '5' }
    : { prompt: job.prompt, aspect_ratio: aspectRatio, duration: '5' };

  const res = await fetch(`https://queue.fal.run/${endpoint}`, {
    method: 'POST',
    headers: {
      'Authorization': `Key ${API_CONFIG.FAL.API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) throw new Error(`Fal.ai lỗi ${res.status}: ${await res.text()}`);

  const data = await res.json();
  return { requestId: data.request_id, endpoint };
}

async function falPoll({ requestId, endpoint }, onProgress) {
  let retries = 0;

  while (retries < API_CONFIG.MAX_POLL_RETRIES) {
    await sleep(API_CONFIG.POLL_INTERVAL_MS);

    const res = await fetch(`https://queue.fal.run/${endpoint}/requests/${requestId}/status`, {
      headers: { 'Authorization': `Key ${API_CONFIG.FAL.API_KEY}` },
    });

    if (!res.ok) throw new Error(`Fal polling lỗi ${res.status}`);
    const data = await res.json();

    if (data.status === 'COMPLETED') {
      const resultRes = await fetch(`https://queue.fal.run/${endpoint}/requests/${requestId}`, {
        headers: { 'Authorization': `Key ${API_CONFIG.FAL.API_KEY}` },
      });
      const result = await resultRes.json();
      const videos = (result.video ? [result.video.url] : result.videos?.map(v => v.url) || []);
      if (videos.length === 0) throw new Error('Không có video nào được trả về');
      return videos;
    }

    if (data.status === 'FAILED') throw new Error(data.error || 'Fal.ai thất bại');

    if (onProgress) onProgress(Math.min(88, retries * (88 / API_CONFIG.MAX_POLL_RETRIES)));
    retries++;
  }

  throw new Error('Hết thời gian chờ (timeout)');
}

async function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/* ════════════════════════════════════════════════
   RUNWAY ML (Gen-3 Alpha)
════════════════════════════════════════════════ */

async function runwaySubmit(job) {
  const aspectRatio = ASPECT_MAP[job.ratio]?.runway || '1280:768';
  const [width, height] = aspectRatio.split(':').map(Number);
  const isImageInput = job.type !== 'Văn bản thành video';

  const body = {
    model: 'gen3a_turbo',
    promptText: job.prompt,
    ratio: aspectRatio,
    duration: 5,
  };

  if (isImageInput && job.file) {
    body.promptImage = await fileToDataUrl(job.file);
  }

  const res = await fetch('https://api.dev.runwayml.com/v1/image_to_video', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${API_CONFIG.RUNWAY.API_KEY}`,
      'Content-Type': 'application/json',
      'X-Runway-Version': '2024-11-06',
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) throw new Error(`Runway lỗi ${res.status}: ${await res.text()}`);
  const data = await res.json();
  return data.id;
}

async function runwayPoll(taskId, onProgress) {
  let retries = 0;

  while (retries < API_CONFIG.MAX_POLL_RETRIES) {
    await sleep(API_CONFIG.POLL_INTERVAL_MS);

    const res = await fetch(`https://api.dev.runwayml.com/v1/tasks/${taskId}`, {
      headers: {
        'Authorization': `Bearer ${API_CONFIG.RUNWAY.API_KEY}`,
        'X-Runway-Version': '2024-11-06',
      },
    });

    if (!res.ok) throw new Error(`Runway polling lỗi ${res.status}`);
    const data = await res.json();

    if (data.status === 'SUCCEEDED') {
      const videos = data.output || [];
      if (videos.length === 0) throw new Error('Không có video nào được trả về');
      return videos;
    }

    if (data.status === 'FAILED') throw new Error(data.failure || 'Runway thất bại');

    if (onProgress && data.progress != null) onProgress(Math.round(data.progress * 100));
    else if (onProgress) onProgress(Math.min(88, retries * (88 / API_CONFIG.MAX_POLL_RETRIES)));

    retries++;
  }

  throw new Error('Hết thời gian chờ (timeout)');
}

/* ════════════════════════════════════════════════
   DISPATCHER — hàm chính được gọi từ app.js
════════════════════════════════════════════════ */

/**
 * Gửi một job lên API tương ứng và chờ kết quả.
 *
 * @param {Object} job         - job object từ app.js
 * @param {Function} onProgress - callback(percent: number) cập nhật tiến trình
 * @returns {string[]}          - mảng URL video đã tạo
 */
async function submitJobToAPI(job, onProgress) {
  const mapping = MODEL_MAP[job.model];

  if (!mapping) throw new Error(`Mô hình "${job.model}" chưa được hỗ trợ`);
  if (mapping.provider === 'unsupported') throw new Error(`Mô hình "${job.model}" chưa có API công khai`);

  switch (mapping.provider) {

    case 'google': {
      if (!API_CONFIG.GOOGLE.PROJECT_ID || API_CONFIG.GOOGLE.PROJECT_ID === 'YOUR_PROJECT_ID')
        throw new Error('Chưa cấu hình Google Project ID trong config.js');
      if (!API_CONFIG.GOOGLE.ACCESS_TOKEN || API_CONFIG.GOOGLE.ACCESS_TOKEN === 'YOUR_GOOGLE_ACCESS_TOKEN')
        throw new Error('Chưa cấu hình Google Access Token trong config.js');

      const operationName = await googleSubmit(job);
      onProgress(10);
      return await googlePoll(operationName, onProgress);
    }

    case 'fal': {
      if (!API_CONFIG.FAL.API_KEY || API_CONFIG.FAL.API_KEY === 'YOUR_FAL_API_KEY')
        throw new Error('Chưa cấu hình Fal.ai API Key trong config.js');

      const opRef = await falSubmit(job);
      onProgress(10);
      return await falPoll(opRef, onProgress);
    }

    case 'runway': {
      if (!API_CONFIG.RUNWAY.API_KEY || API_CONFIG.RUNWAY.API_KEY === 'YOUR_RUNWAY_API_KEY')
        throw new Error('Chưa cấu hình Runway API Key trong config.js');

      const taskId = await runwaySubmit(job);
      onProgress(10);
      return await runwayPoll(taskId, onProgress);
    }

    default:
      throw new Error(`Provider không xác định: ${mapping.provider}`);
  }
}
