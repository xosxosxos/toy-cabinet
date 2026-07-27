(() => {
  const layer = document.getElementById("cosmicMediaLayer");
  if (!layer) return;

  const buffers = [...layer.querySelectorAll("[data-cosmic-buffer]")];
  if (buffers.length !== 2) return;

  const compact = window.matchMedia("(max-width: 760px)").matches;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const sources = [
    {
      type: reduced ? "image" : "video",
      src: reduced
        ? "/static/assets/cosmos/lagoon-nebula-poster.jpg"
        : compact
          ? "/static/assets/cosmos/lagoon-nebula-1080p.mp4"
          : "/static/assets/cosmos/lagoon-nebula-4k.mp4",
      poster: "/static/assets/cosmos/lagoon-nebula-poster.jpg"
    },
    { type: "image", src: "/static/assets/cosmos/backgrounds/exposed-cranium-nebula.jpg" },
    { type: "image", src: "/static/assets/cosmos/backgrounds/bullet-cluster.jpg" },
    { type: "image", src: "/static/assets/cosmos/backgrounds/pillars-of-creation-miri.png" },
    { type: "image", src: "/static/assets/cosmos/backgrounds/webb-first-deep-field.png" }
  ];

  let activeBuffer = 0;
  let activeSource = Math.floor(Math.random() * sources.length);
  let transitionTimer = 0;
  let generation = 0;
  let firstTransition = true;

  function nextSourceIndex() {
    const candidates = sources.map((_, index) => index).filter(index => index !== activeSource);
    return candidates[Math.floor(Math.random() * candidates.length)];
  }

  function waitForEvent(target, eventName, errorName) {
    return new Promise((resolve, reject) => {
      const complete = () => {
        target.removeEventListener(eventName, complete);
        target.removeEventListener(errorName, fail);
        resolve();
      };
      const fail = () => {
        target.removeEventListener(eventName, complete);
        target.removeEventListener(errorName, fail);
        reject(new Error(`Unable to prepare cosmic media: ${target.currentSrc || target.src}`));
      };
      target.addEventListener(eventName, complete, { once: true });
      target.addEventListener(errorName, fail, { once: true });
    });
  }

  async function createMedia(source) {
    if (source.type === "video") {
      const video = document.createElement("video");
      video.className = "cosmic-media-visual";
      video.muted = true;
      video.loop = true;
      video.autoplay = true;
      video.playsInline = true;
      video.preload = "auto";
      video.poster = source.poster || "";
      const ready = waitForEvent(video, "loadeddata", "error");
      video.src = source.src;
      video.load();
      await ready;
      return video;
    }

    const image = new Image();
    image.className = "cosmic-media-visual";
    image.decoding = "async";
    image.loading = "eager";
    image.src = source.src;
    if (image.decode) await image.decode();
    else await waitForEvent(image, "load", "error");
    return image;
  }

  function scheduleNext() {
    window.clearTimeout(transitionTimer);
    if (reduced || document.hidden) return;
    const delay = firstTransition
      ? 42000 + Math.random() * 18000
      : 52000 + Math.random() * 28000;
    firstTransition = false;
    transitionTimer = window.setTimeout(transitionToNext, delay);
  }

  async function transitionToNext() {
    const token = ++generation;
    const nextSource = nextSourceIndex();
    const nextBuffer = activeBuffer === 0 ? 1 : 0;
    try {
      const media = await createMedia(sources[nextSource]);
      if (token !== generation) return;
      buffers[nextBuffer].replaceChildren(media);
      await media.play?.().catch(() => {});
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (token !== generation) return;
          layer.classList.add("is-dissolving");
          buffers[nextBuffer].classList.add("is-active");
          buffers[activeBuffer].classList.remove("is-active");
          const retiringBuffer = activeBuffer;
          const finish = event => {
            if (event && event.propertyName !== "opacity") return;
            buffers[nextBuffer].removeEventListener("transitionend", finish);
            buffers[retiringBuffer].querySelector("video")?.pause();
            buffers[retiringBuffer].replaceChildren();
            layer.classList.remove("is-dissolving");
            activeBuffer = nextBuffer;
            activeSource = nextSource;
            scheduleNext();
          };
          buffers[nextBuffer].addEventListener("transitionend", finish);
        });
      });
    } catch {
      scheduleNext();
    }
  }

  async function initialize() {
    try {
      const media = await createMedia(sources[activeSource]);
      buffers[0].replaceChildren(media);
      await media.play?.().catch(() => {});
    } finally {
      scheduleNext();
    }
  }

  document.addEventListener("visibilitychange", () => {
    window.clearTimeout(transitionTimer);
    if (document.hidden) {
      buffers[activeBuffer].querySelector("video")?.pause();
      return;
    }
    buffers[activeBuffer].querySelector("video")?.play().catch(() => {});
    scheduleNext();
  });

  initialize();
})();
