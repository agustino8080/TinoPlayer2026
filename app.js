// Inicialización
document.getElementById('year').textContent = new Date().getFullYear();

let currentPlaylist = [];
let currentHls = null;
let currentAdIndex = 0;
let deferredPrompt;
let isVerifying = false;

const playlistContainer = document.getElementById('playlist-container');
const playlistEl = document.getElementById('playlist');
const player = document.getElementById('player');
const statusEl = document.getElementById('status');
const textOutput = document.getElementById('text-output');
const adImages = document.querySelectorAll('#ad-images .ad-container');
const installBanner = document.getElementById('install-banner');
const installBtn = document.getElementById('install-btn');
const closeInstallBtn = document.getElementById('close-install');
const progressBar = document.getElementById('progress-bar');
const progressFill = document.getElementById('progress-fill');
const m3uSelect = document.getElementById('m3u-select');

// URL del repositorio GitHub
const GITHUB_REPO = 'agustino8080/listam3u';
const GITHUB_API = `https://api.github.com/repos/${GITHUB_REPO}/contents`;
const GITHUB_RAW = `https://raw.githubusercontent.com/${GITHUB_REPO}/main`;

// Detectar plataforma
const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);

// Registrar Service Worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js')
      .then(reg => console.log('✅ Service Worker registrado:', reg.scope))
      .catch(err => console.error('❌ Error al registrar SW:', err));
  });
}

// Cargar listas desde GitHub al iniciar
window.addEventListener('load', loadGitHubPlaylists);

async function loadGitHubPlaylists() {
  try {
    setStatus('⏳ Cargando listas desde GitHub...', true);
    
    const response = await fetch(GITHUB_API);
    if (!response.ok) throw new Error('Error al cargar repositorio');
    
    const files = await response.json();
    const m3uFiles = files.filter(file => 
      file.name.endsWith('.m3u') || file.name.endsWith('.m3u8') || file.name.endsWith('.txt')
    );
    
    // Limpiar select
    m3uSelect.innerHTML = '<option value="">🔽 Selecciona una lista M3U</option>';
    
    // Agregar archivos encontrados
    m3uFiles.forEach(file => {
      const option = document.createElement('option');
      option.value = file.download_url || `${GITHUB_RAW}/${file.name}`;
      option.textContent = `📄 ${file.name.replace('.m3u', '').replace('.m3u8', '').replace('.txt', '')}`;
      m3uSelect.appendChild(option);
    });
    
    if (m3uFiles.length > 0) {
      setStatus(`✅ ${m3uFiles.length} listas disponibles en el repositorio`);
    } else {
      setStatus('⚠️ No se encontraron listas M3U en el repositorio');
      m3uSelect.innerHTML = '<option value="">⚠️ No hay listas disponibles</option>';
    }
    
    // Cargar playlist guardada si existe
    try {
      const savedPlaylist = localStorage.getItem('m3u_playlist');
      if (savedPlaylist) {
        currentPlaylist = JSON.parse(savedPlaylist);
        populatePlaylist(currentPlaylist);
        setStatus(`✅ ${currentPlaylist.length} canales cargados desde caché`);
      }
    } catch (e) {
      console.warn('No se pudo cargar playlist guardada:', e);
    }
    
  } catch (error) {
    console.error('Error cargando listas de GitHub:', error);
    setStatus('❌ Error al cargar listas del repositorio');
    m3uSelect.innerHTML = '<option value="">❌ Error al cargar listas</option>';
  }
}

// PWA: Detectar evento de instalación
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  installBanner.style.display = 'flex';
});

installBtn.addEventListener('click', async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  const { outcome } = await deferredPrompt.userChoice;
  if (outcome === 'accepted') {
    console.log('✅ Usuario aceptó instalar la PWA');
  }
  deferredPrompt = null;
  installBanner.style.display = 'none';
});

closeInstallBtn.addEventListener('click', () => {
  installBanner.style.display = 'none';
});

window.addEventListener('appinstalled', () => {
  console.log('✅ PWA instalada exitosamente');
  installBanner.style.display = 'none';
});

// Funciones de utilidad
function setStatus(msg, loading = false) {
  statusEl.innerHTML = msg + (loading ? '<span class="loading"></span>' : '');
}

function setProgress(percent) {
  if (percent > 0) {
    progressBar.style.display = 'block';
    progressFill.style.width = percent + '%';
  } else {
    progressBar.style.display = 'none';
    progressFill.style.width = '0%';
  }
}

function clearVideo() {
  if (currentHls) {
    currentHls.destroy();
    currentHls = null;
  }
  player.pause();
  player.removeAttribute('src');
  player.load();
}

function isValidURL(string) {
  try {
    const url = new URL(string);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch (_) {
    return false;
  }
}

async function checkLinkStatus(url, timeout = 5000) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);
  
  try {
    const response = await fetch(url, {
      method: 'HEAD',
      signal: controller.signal,
      mode: 'no-cors'
    });
    clearTimeout(timeoutId);
    return { status: 'online', url };
  } catch (error) {
    clearTimeout(timeoutId);
    if (error.name === 'AbortError') {
      return { status: 'timeout', url };
    }
    return { status: 'offline', url };
  }
}

async function verifyAllLinks() {
  if (currentPlaylist.length === 0) {
    alert('Primero carga una lista M3U');
    return;
  }
  
  if (isVerifying) {
    alert('Ya hay una verificación en progreso');
    return;
  }
  
  isVerifying = true;
  setStatus('🔍 Verificando links...', true);
  setProgress(0);
  
  let online = 0;
  let offline = 0;
  let timeout = 0;
  
  for (let i = 0; i < currentPlaylist.length; i++) {
    const channel = currentPlaylist[i];
    const progress = ((i + 1) / currentPlaylist.length) * 100;
    setProgress(progress);
    setStatus(`🔍 Verificando ${i + 1}/${currentPlaylist.length}: ${channel.name}`, true);
    
    const item = playlistEl.children[i];
    if (item) {
      item.classList.remove('online', 'offline', 'checking');
      item.classList.add('checking');
      
      let badge = item.querySelector('.status-badge');
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'status-badge checking';
        item.appendChild(badge);
      }
      badge.textContent = '⏳';
      badge.className = 'status-badge checking';
    }
    
    const result = await checkLinkStatus(channel.url, 5000);
    channel.linkStatus = result.status;
    
    if (item) {
      item.classList.remove('checking');
      badge.classList.remove('checking');
      
      if (result.status === 'online') {
        item.classList.add('online');
        badge.className = 'status-badge online';
        badge.textContent = '✓';
        online++;
      } else if (result.status === 'timeout') {
        item.classList.add('offline');
        badge.className = 'status-badge offline';
        badge.textContent = '⏱';
        timeout++;
      } else {
        item.classList.add('offline');
        badge.className = 'status-badge offline';
        badge.textContent = '✗';
        offline++;
      }
    }
  }
  
  isVerifying = false;
  setProgress(0);
  setStatus(`✅ Verificación completa: ${online} online | ${offline} offline | ${timeout} timeout`);
  
  try {
    localStorage.setItem('m3u_playlist', JSON.stringify(currentPlaylist));
  } catch (e) {
    console.warn('No se pudo guardar en localStorage:', e);
  }
}

// Cargar M3U seleccionada
function loadSelectedM3U() {
  const selectedURL = m3uSelect.value;
  const m3uFile = document.getElementById('m3u-file').files[0];

  if (selectedURL && selectedURL !== 'loading' && selectedURL !== '') {
    setStatus('⏳ Cargando lista seleccionada...', true);
    fetchM3UFromURL(selectedURL);
  } else if (m3uFile) {
    setStatus('⏳ Cargando lista desde archivo...', true);
    fetchM3UFromFile(m3uFile);
  } else {
    alert('Por favor, selecciona una lista del menú o carga un archivo M3U');
  }
}

function fetchM3UFromURL(url) {
  fetch(url)
    .then(response => {
      if (!response.ok) throw new Error('No se pudo descargar la lista.');
      return response.text();
    })
    .then(data => processM3UData(data))
    .catch(error => {
      console.error('Error fetching M3U from URL:', error);
      setStatus('❌ Error al cargar la lista desde URL.');
      alert('❌ Error al cargar la lista M3U.\n\nIntenta con otra lista o carga un archivo local.');
    });
}

function fetchM3UFromFile(file) {
  const reader = new FileReader();
  reader.onload = function(event) {
    processM3UData(event.target.result);
  };
  reader.onerror = function(error) {
    console.error('Error reading M3U file:', error);
    setStatus('❌ Error al leer el archivo.');
    alert('❌ Error al leer el archivo M3U. Verifica que sea un archivo válido.');
  };
  reader.readAsText(file, 'UTF-8');
}

function processM3UData(data) {
  const lines = data.split(/\r?\n/);
  const playlist = [];
  let channelInfo = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;

    if (line.startsWith('#EXTINF:')) {
      const commaIndex = line.indexOf(',');
      const meta = commaIndex >= 0 ? line.slice(0, commaIndex) : line;
      const name = commaIndex >= 0 ? line.slice(commaIndex + 1).trim() : 'Sin nombre';

      const getAttr = (attr) => {
        const match = meta.match(new RegExp(attr + '="([^"]*)"'));
        return match ? match[1] : '';
      };

      channelInfo = {
        name: name || getAttr('tvg-name') || 'Sin nombre',
        tvgLogo: getAttr('tvg-logo'),
        groupTitle: getAttr('group-title') || 'General',
        tvgId: getAttr('tvg-id'),
        url: '',
        linkStatus: 'unknown'
      };
    } else if (!line.startsWith('#')) {
      if (channelInfo && (isValidURL(line) || line.includes('/'))) {
        channelInfo.url = line;
        playlist.push({ ...channelInfo });
        channelInfo = null;
      } else if (channelInfo) {
        console.warn('URL inválida:', line);
        channelInfo = null;
      }
    }
  }

  currentPlaylist = playlist;
  
  try {
    localStorage.setItem('m3u_playlist', JSON.stringify(playlist));
  } catch (e) {
    console.warn('No se pudo guardar en localStorage:', e);
  }
  
  populatePlaylist(playlist);

  if (playlist.length > 0) {
    setStatus(`✅ Lista cargada: ${playlist.length} canales encontrados`);
    textOutput.style.display = 'block';
    textOutput.textContent = playlist
      .map((ch, index) => `${index + 1}. ${ch.name} | ${ch.groupTitle}`)
      .join('\n');
    
    if (isMobile) {
      setStatus(`✅ ${playlist.length} canales. Toca un canal para reproducir`);
    } else {
      playVideo(playlist[0].url, 0);
    }
  } else {
    setStatus('⚠️ No se encontraron canales válidos en la lista');
    textOutput.style.display = 'block';
    textOutput.textContent = 'La lista no contiene canales reproducibles.';
  }
}

function populatePlaylist(playlist) {
  playlistEl.innerHTML = '';

  playlist.forEach((item, index) => {
    const channelItem = document.createElement('div');
    channelItem.classList.add('playlist-item');
    
    if (item.linkStatus === 'online') {
      channelItem.classList.add('online');
    } else if (item.linkStatus === 'offline' || item.linkStatus === 'timeout') {
      channelItem.classList.add('offline');
    }
    
    channelItem.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px;">
        ${item.tvgLogo ? `<img src="${item.tvgLogo}" alt="${item.name}" style="width:36px;height:36px;border-radius:50%;object-fit:cover;background:#111;flex-shrink:0;" loading="lazy" onerror="this.style.display='none'">` : ''}
        <div style="flex:1;overflow:hidden;">
          <div style="font-weight:700;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${item.name}</div>
          <div style="font-size:12px;opacity:.75;">${item.groupTitle}</div>
        </div>
      </div>
      ${item.linkStatus !== 'unknown' ? `<span class="status-badge ${item.linkStatus === 'online' ? 'online' : 'offline'}">${item.linkStatus === 'online' ? '✓' : '✗'}</span>` : ''}
    `;
    channelItem.addEventListener('click', () => playVideo(item.url, index));
    playlistEl.appendChild(channelItem);
  });
}

function playVideo(url, index) {
  clearVideo();
  setActiveItem(index);

  const channel = currentPlaylist[index];
  if (channel) {
    if (channel.linkStatus === 'offline' || channel.linkStatus === 'timeout') {
      setStatus(`⚠️ Advertencia: Este canal puede estar offline. Intentando: ${channel.name}`);
    } else {
      setStatus(`▶️ Reproduciendo: ${channel.name}`, true);
    }
  }

  const isM3U8 = /\.m3u8(\?|$)/i.test(url);

  if (isIOS || (isSafari && player.canPlayType('application/vnd.apple.mpegurl'))) {
    player.src = url;
    player.play()
      .then(() => {
        setStatus(`▶️ Reproduciendo: ${channel.name}`);
      })
      .catch((error) => {
        console.error('Playback error:', error);
        setStatus(`❌ Error: ${channel.name} no disponible`);
      });
  }
  else if (isM3U8 && window.Hls && Hls.isSupported()) {
    currentHls = new Hls({
      enableWorker: true,
      lowLatencyMode: true,
      backBufferLength: 90,
      maxBufferLength: 30,
      maxMaxBufferLength: 60,
      maxBufferSize: 60 * 1000 * 1000,
      maxBufferHole: 0.5,
    });
    
    currentHls.loadSource(url);
    currentHls.attachMedia(player);
    
    currentHls.on(Hls.Events.MANIFEST_PARSED, function() {
      player.play()
        .then(() => {
          setStatus(`▶️ Reproduciendo: ${channel.name}`);
        })
        .catch(() => {
          setStatus(`⚠️ Toca play para ver: ${channel.name}`);
        });
    });
    
    currentHls.on(Hls.Events.ERROR, function(event, data) {
      console.error('HLS error:', data);
      if (data.fatal) {
        switch (data.type) {
          case Hls.ErrorTypes.NETWORK_ERROR:
            setStatus(`❌ Error de red: ${channel.name} - Canal offline`);
            currentHls.startLoad();
            break;
          case Hls.ErrorTypes.MEDIA_ERROR:
            setStatus(`⚠️ Error de medio, intentando recuperar...`);
            currentHls.recoverMediaError();
            break;
          default:
            setStatus(`❌ Canal no disponible: ${channel.name}`);
            currentHls.destroy();
            break;
        }
      }
    });
  }
  else {
    player.src = url;
    player.play()
      .then(() => {
        setStatus(`▶️ Reproduciendo: ${channel.name}`);
      })
      .catch(() => {
        setStatus(`❌ Error: ${channel.name} no disponible`);
      });
  }
}

function setActiveItem(index) {
  document.querySelectorAll('.playlist-item').forEach((item, i) => {
    item.classList.toggle('active', i === index);
  });
  
  if (isMobile) {
    const activeItem = playlistEl.children[index];
    if (activeItem) {
      activeItem.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }
}

function clearPlaylist() {
  currentPlaylist = [];
  playlistEl.innerHTML = '';
  textOutput.style.display = 'none';
  textOutput.textContent = '';
  setStatus('🧹 Lista limpiada.');
  setProgress(0);
  clearVideo();
  m3uSelect.selectedIndex = 0;
  
  try {
    localStorage.removeItem('m3u_playlist');
  } catch (e) {
    console.warn('No se pudo limpiar localStorage:', e);
  }
}

function buyProduct(productName) {
  const phoneNumber = '593964597240';
  const message = `Hola, estoy interesado en comprar ${productName}`;
  const whatsappURL = `https://wa.me/${phoneNumber}?text=${encodeURIComponent(message)}`;
  
  if (isMobile) {
    window.location.href = whatsappURL;
  } else {
    window.open(whatsappURL, '_blank', 'noopener,noreferrer');
  }
}

// Carrusel de anuncios
function scrollAds() {
  if (!adImages.length) return;
  adImages.forEach(ad => ad.classList.remove('active'));
  adImages[currentAdIndex].classList.add('active');
  currentAdIndex = (currentAdIndex + 1) % adImages.length;
}

if (window.innerWidth >= 1024) {
  setInterval(scrollAds, 3500);
  scrollAds();
}

if (isIOS) {
  player.addEventListener('play', function(e) {
    e.preventDefault();
  }, false);
}

window.addEventListener('beforeunload', function() {
  if (currentHls) {
    currentHls.destroy();
  }
});
