/**
 * 播放引擎：真实音频（<audio>）与虚拟时钟（无音频时的回退）共用同一套控制接口。
 * UI 层只读取 onTick 汇报的时间，不直接操作 audio 元素。
 */
export function createPlayback({ audio, onTick, onPlayStateChange, onError, onEnded }) {
  let duration = 0;
  let source = 'virtual'; // 'audio' | 'virtual'
  let playing = false;
  let rate = 1;
  let virtualBase = 0;
  let anchorWall = 0;
  let rafId = null;
  let endedFired = false;
  let volume = 1;
  let muted = false;

  function applyVolume() {
    if (!audio) return;
    audio.volume = Math.min(1, Math.max(0, volume));
    audio.muted = Boolean(muted);
  }

  function nowWall() {
    return typeof performance !== 'undefined' ? performance.now() : Date.now();
  }

  function getTime() {
    if (source === 'audio' && audio) {
      if (audio.ended) return duration;
      const t = Number(audio.currentTime) || 0;
      return Math.min(Math.max(t, 0), duration);
    }
    if (!playing) return Math.min(Math.max(virtualBase, 0), duration);
    const elapsed = ((nowWall() - anchorWall) / 1000) * rate;
    return Math.min(Math.max(virtualBase + elapsed, 0), duration);
  }

  function clamp(t) {
    const n = Number(t) || 0;
    return Math.min(Math.max(n, 0), duration);
  }

  function emit() {
    onTick?.(getTime());
  }

  function cancelLoop() {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function loop() {
    if (!playing) return;
    if (source === 'virtual' && getTime() >= duration - 1e-4) {
      finish();
      return;
    }
    emit();
    rafId = requestAnimationFrame(loop);
  }

  function startLoop() {
    cancelLoop();
    rafId = requestAnimationFrame(loop);
  }

  function finish() {
    if (!playing && endedFired) return;
    const wasPlaying = playing;
    if (source === 'virtual') virtualBase = duration;
    playing = false;
    cancelLoop();
    if (!endedFired) {
      endedFired = true;
      onPlayStateChange?.(false, 'ended');
      onEnded?.();
    } else if (wasPlaying) {
      onPlayStateChange?.(false, 'ended');
    }
    emit();
  }

  // 如果真实音频提前自然播完，跟随 audio 的 ended 事件收尾
  function handleAudioEnded() {
    if (source !== 'audio') return;
    finish();
  }

  function handleAudioError() {
    if (source !== 'audio') return;
    playing = false;
    cancelLoop();
    onPlayStateChange?.(false, 'error');
    onError?.(audio?.error);
  }

  audio?.addEventListener('ended', handleAudioEnded);
  audio?.addEventListener('error', handleAudioError);

  /**
   * 载入新场景。
   * @param {{audioSrc?: string|null, duration:number}} options
   */
  function load({ audioSrc = null, duration: d }) {
    cancelLoop();
    playing = false;
    rate = 1;
    endedFired = false;
    duration = Math.max(0, Number(d) || 0);
    virtualBase = 0;
    anchorWall = nowWall();
    if (audioSrc && audio) {
      source = 'audio';
      audio.pause();
      audio.src = audioSrc;
      audio.playbackRate = 1;
      applyVolume();
      audio.load();
    } else {
      source = 'virtual';
      if (audio) {
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      }
    }
    onPlayStateChange?.(false, 'idle');
    emit();
  }

  async function play() {
    if (playing || duration <= 0) return;
    if (getTime() >= duration - 0.05) seek(0);
    endedFired = false;
    if (source === 'audio' && audio) {
      try {
        audio.playbackRate = rate;
        applyVolume();
        await audio.play();
      } catch (err) {
        onError?.(err);
        return;
      }
    } else {
      virtualBase = clamp(getTime());
      anchorWall = nowWall();
    }
    if (playing) return;
    playing = true;
    onPlayStateChange?.(true, 'playing');
    startLoop();
  }

  function pause() {
    if (!playing) return;
    if (source === 'audio' && audio) {
      audio.pause();
    } else {
      virtualBase = clamp(getTime());
    }
    playing = false;
    cancelLoop();
    onPlayStateChange?.(false, 'paused');
    emit();
  }

  function toggle() {
    if (playing) pause();
    else play();
  }

  function seek(t) {
    const target = clamp(t);
    endedFired = false;
    if (source === 'audio' && audio) {
      try {
        audio.currentTime = target;
      } catch {
        // 元数据尚未载入时忽略，待 canplay 后用户再次拖动即可
      }
    } else {
      virtualBase = target;
      anchorWall = nowWall();
    }
    emit();
  }

  function restart() {
    const wasPlaying = playing;
    if (!wasPlaying) {
      seek(0);
      return play();
    }
    seek(0);
    // 音频在播放中 seek 到 0 会继续播放；虚拟时钟已在 seek 中重置锚点
    endedFired = false;
    onPlayStateChange?.(true, 'playing');
  }

  function setRate(next) {
    const r = Number(next);
    if (!(r > 0)) return;
    if (source === 'virtual' && playing) {
      virtualBase = clamp(getTime());
      anchorWall = nowWall();
    }
    rate = r;
    if (source === 'audio' && audio) audio.playbackRate = r;
    emit();
  }

  function setVolume(next) {
    const v = Number(next);
    if (!Number.isFinite(v)) return;
    volume = Math.min(1, Math.max(0, v));
    applyVolume();
  }

  function setMuted(next) {
    muted = Boolean(next);
    applyVolume();
  }

  function getState() {
    return { playing, time: getTime(), duration, rate, source, volume, muted };
  }

  return {
    load,
    play,
    pause,
    toggle,
    seek,
    restart,
    setRate,
    setVolume,
    setMuted,
    getTime,
    getState,
  };
}
