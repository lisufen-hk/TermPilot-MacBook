/**
 * 实时麦克风适配层：Web Speech API（Chrome / Edge 支持较好）。
 * 不支持时返回明确错误，由界面降级到模拟演示。
 * 注意：Chrome 的语音识别会把音频发送到其云端服务，涉密会议请勿使用。
 */

const ERROR_MESSAGES = {
  'not-allowed': '麦克风权限被拒绝，或浏览器禁止了语音识别服务。请在地址栏检查麦克风权限后重试。',
  'service-not-allowed': '浏览器禁止了语音识别服务。请检查浏览器设置，或改用模拟演示。',
  'audio-capture': '没有检测到可用的麦克风，请检查系统输入设备。',
  'no-speech': '暂时没有检测到语音，仍在聆听。',
  network: '语音识别服务连接失败。Chrome 的识别服务需要网络，请检查网络后重试。',
  'language-not-supported': '当前浏览器不支持所选语言的语音识别。',
  'bad-grammar': '语音识别语法配置出错，请改用模拟演示。',
};

export function getSpeechSupport() {
  if (typeof window === 'undefined') return { supported: false, Ctor: null };
  const Ctor = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  return { supported: Boolean(Ctor), Ctor };
}

export function speechErrorMessage(code) {
  return ERROR_MESSAGES[code] || `语音识别出错（${code || '未知错误'}）。`;
}

/**
 * @param {object} handlers
 * @param {(text:string)=>void} handlers.onInterim
 * @param {(text:string, meta:{confidence:number|null})=>void} handlers.onFinal
 * @param {(state:'starting'|'listening'|'stopped'|'error'|'unsupported')=>void} handlers.onState
 * @param {(info:{code:string, message:string, fatal:boolean})=>void} handlers.onError
 */
export function createSpeechEngine({ lang = 'en-US', onInterim, onFinal, onState, onError } = {}) {
  const { supported, Ctor } = getSpeechSupport();
  let recognition = null;
  let wanted = false;
  let restartTimer = null;
  let starting = false;

  function clearTimer() {
    if (restartTimer) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
  }

  function fail(code, fatal = true) {
    const message = speechErrorMessage(code);
    if (fatal) {
      wanted = false;
      clearTimer();
      onState?.('error');
    }
    onError?.({ code, message, fatal });
  }

  function startRecognition() {
    if (!wanted || !recognition) return;
    starting = true;
    try {
      recognition.start();
    } catch (err) {
      starting = false;
      // InvalidStateError：上一次会话尚未完全结束，稍后重试
      if (wanted && err && err.name === 'InvalidStateError') {
        clearTimer();
        restartTimer = setTimeout(startRecognition, 300);
      } else if (wanted) {
        fail('unknown', true);
      }
    }
  }

  function start() {
    if (!supported) {
      onState?.('unsupported');
      onError?.({
        code: 'unsupported',
        message: '当前浏览器不支持 Web Speech API 实时语音识别（建议使用 Chrome 或 Edge）。模拟演示不受影响，已保持在模拟模式。',
        fatal: true,
      });
      return false;
    }
    if (wanted) return true;
    wanted = true;
    clearTimer();

    recognition = new Ctor();
    recognition.lang = lang;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      starting = false;
      if (wanted) onState?.('listening');
    };
    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const alt = result[0];
        const transcript = (alt && alt.transcript) || '';
        if (result.isFinal) {
          const clean = transcript.trim();
          if (clean) {
            onFinal?.(clean, {
              confidence: typeof alt.confidence === 'number' && alt.confidence > 0 ? alt.confidence : null,
            });
          }
        } else {
          interim += transcript;
        }
      }
      const cleanInterim = interim.trim();
      if (cleanInterim) onInterim?.(cleanInterim);
    };
    recognition.onerror = (event) => {
      const code = event?.error || 'unknown';
      if (code === 'aborted') return;
      if (code === 'no-speech') {
        fail(code, false);
        return;
      }
      fail(code, true);
    };
    recognition.onend = () => {
      starting = false;
      if (wanted) {
        // Chrome 在静音一段时间后会自动结束，这里自动续听
        clearTimer();
        restartTimer = setTimeout(startRecognition, 220);
      } else {
        onState?.('stopped');
      }
    };

    onState?.('starting');
    startRecognition();
    return true;
  }

  function stop() {
    wanted = false;
    clearTimer();
    if (recognition) {
      try {
        recognition.onend = null;
        recognition.stop();
      } catch {
        /* 已结束 */
      }
      recognition = null;
    }
    onState?.('stopped');
  }

  return {
    supported,
    start,
    stop,
    isActive: () => wanted,
  };
}
