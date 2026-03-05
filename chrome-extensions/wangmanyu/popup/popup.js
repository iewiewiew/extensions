/* global WangManyu, chrome */

(function () {
  var AUTO_PLAY_MS = 4000;
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  var FADE_MS = reducedMotion.matches ? 0 : 280;

  var photoEl = document.getElementById('photo');
  var photoIndexEl = document.getElementById('photo-index');
  var photoPrevBtn = document.getElementById('photo-prev-btn');
  var photoNextBtn = document.getElementById('photo-next-btn');
  var quoteEl = document.getElementById('quote');

  var currentIndex = 0;
  var lastQuote = '';
  var slideTimer = null;
  var isSwitching = false;

  function storageGet(keys) {
    return new Promise(function (resolve) {
      chrome.storage.local.get(keys, resolve);
    });
  }

  function storageSet(data) {
    return new Promise(function (resolve) {
      chrome.storage.local.set(data, resolve);
    });
  }

  function photoPath(index) {
    return chrome.runtime.getURL(WangManyu.PHOTOS[index]);
  }

  function updateIndexLabel() {
    photoIndexEl.textContent =
      (currentIndex + 1) + ' / ' + WangManyu.PHOTOS.length;
  }

  function showQuote(text) {
    quoteEl.classList.remove('fade-in');
    void quoteEl.offsetWidth;
    quoteEl.textContent = text;
    quoteEl.classList.add('fade-in');
  }

  async function refreshQuote(forceNew) {
    if (!forceNew && lastQuote) {
      showQuote(lastQuote);
      return;
    }

    var nextQuote = WangManyu.pickQuote(lastQuote);
    lastQuote = nextQuote;
    showQuote(nextQuote);
    await storageSet({ lastQuote: lastQuote });
  }

  function showPhoto(index) {
    return new Promise(function (resolve) {
      currentIndex = index;
      photoEl.classList.add('is-fading');

      window.setTimeout(function () {
        photoEl.src = photoPath(currentIndex);
        updateIndexLabel();
        photoEl.classList.remove('is-fading');
        window.setTimeout(resolve, FADE_MS);
      }, FADE_MS);
    });
  }

  async function goToPhoto(index, refreshText) {
    if (isSwitching || index === currentIndex) {
      return;
    }

    if (index < 0) {
      index = WangManyu.PHOTOS.length - 1;
    }
    if (index >= WangManyu.PHOTOS.length) {
      index = 0;
    }

    isSwitching = true;

    try {
      await showPhoto(index);
      await storageSet({ photoIndex: index });
      if (refreshText !== false) {
        await refreshQuote(true);
      }
    } finally {
      isSwitching = false;
    }
  }

  async function nextPhoto(refreshText) {
    var nextIndex = (currentIndex + 1) % WangManyu.PHOTOS.length;
    await goToPhoto(nextIndex, refreshText);
  }

  async function prevPhoto(refreshText) {
    var prevIndex =
      (currentIndex - 1 + WangManyu.PHOTOS.length) % WangManyu.PHOTOS.length;
    await goToPhoto(prevIndex, refreshText);
  }

  function startAutoPlay() {
    stopAutoPlay();
    if (reducedMotion.matches) return;
    slideTimer = window.setInterval(function () {
      void nextPhoto(true);
    }, AUTO_PLAY_MS);
  }

  function stopAutoPlay() {
    if (slideTimer) {
      window.clearInterval(slideTimer);
      slideTimer = null;
    }
  }

  async function init() {
    var saved = await storageGet({
      photoIndex: 0,
      lastQuote: ''
    });

    var index = saved.photoIndex || 0;
    if (index < 0 || index >= WangManyu.PHOTOS.length) {
      index = 0;
    }

    lastQuote = saved.lastQuote || '';
    currentIndex = index;
    photoEl.src = photoPath(currentIndex);
    updateIndexLabel();
    await refreshQuote(!lastQuote);
    startAutoPlay();
  }

  photoPrevBtn.addEventListener('click', function () {
    void prevPhoto(true);
    startAutoPlay();
  });

  photoNextBtn.addEventListener('click', function () {
    void nextPhoto(true);
    startAutoPlay();
  });

  window.addEventListener('beforeunload', stopAutoPlay);

  void init();
})();
