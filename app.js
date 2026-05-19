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

// PWA: Detectar evento de instalación
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  installBanner.style.display = 'flex';
});

// PWA: Botón de instalación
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

// Cerrar banner de instalación
closeInstallBtn.addEventListener('click', () => {
  installBanner.style.display = 'none';
});

// Detectar cuando la app ya está instalada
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

// Validar si es URL válida (http o https)
function isValidURL(string) {
  try {
    const url = new URL(string);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch (_) {
    return false;
  }
}

// Verificar si un link funciona
async function checkLinkStatus(url, timeout = 5000) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);
  
  try {
    const response = await fetch(url, {
      method: 'HEAD',
      signal: controller.signal,
      mode: 'no-cors' // Para evitar problemas CORS en verificación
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

// Verificar todos los links de la playlist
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
    
    // Marcar como checking
    const item = playlistEl.children[i];
    if (item) {
      item.classList.remove('online', 'offline', 'checking');
      item.classList.add('checking');
      
      // Añadir o actualizar badge
      let badge = item.querySelector('.status-badge');
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'status-badge checking';
        item.appendChild(badge);
      }
      badge.textContent = '⏳';
      badge.className = 'status-badge checking';
    }
    
    // Verificar link
    const result = await checkLinkStatus(channel.url, 5000);
    channel.linkStatus = result.status;
    
    // Actualizar UI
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
  
  // Guardar estado de verificación
  try {
    localStorage.setItem('m3u_playlist', JSON.stringify(currentPlaylist));
  } catch (e) {
    console.warn('No se pudo guardar en localStorage:', e);
  }
}

// Cargar M3U
function loadM3U() {
  const m3uURL = document.getElementById('m3u-url').value.trim();
  const m3uFile = document.getElementById('m3u-file').files[0];

  if (m3uURL) {
    // Validar que sea URL válida
    if (!isValidURL(m3uURL)) {
      alert('Por favor, introduce una URL válida que comience con http:// o https://');
      return;
    }
    setStatus('Cargando lista desde URL', true);
    fetchM3UFromURL(m3uURL);
  } else if (m3uFile) {
    setStatus('Cargando lista desde archivo', true);
    fetchM3UFromFile(m3uFile);
  } else {
    alert('Por favor, introduce una URL o selecciona un archivo M3U.');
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
      
      if (error.message.includes('CORS') || error.message.includes('fetch')) {
        alert('❌ Error de CORS: El servidor no permite cargar la lista desde tu navegador.\n\n💡 Solución:\n1. Descarga el archivo M3U\n2. Usa el botón "Seleccionar archivo"');
      } else {
        alert('❌ Error al cargar la lista M3U desde la URL.\n\n✓ Verifica que sea una URL válida\n✓ Asegúrate que comience con http:// o https://\n✓ O intenta cargar un archivo local');
      }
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
      // Validar que sea URL válida (http o https)
      if (channelInfo && isValidURL(line)) {
        channelInfo.url = line;
        playlist.push({ ...channelInfo });
        channelInfo = null;
      } else if (channelInfo) {
        console.warn('URL inválida o no soportada:', line);
        channelInfo = null;
      }
    }
  }

  currentPlaylist = playlist;
  
  // Guardar en localStorage para persistencia
  try {
    localStorage.setItem('m3u_playlist', JSON.stringify(playlist));
  } catch (e) {
    console.warn('No se pudo guardar en localStorage:', e);
  }
  
  populatePlaylist(playlist);

  if (playlist.length > 0) {
    setStatus(`✅ Lista cargada: ${playlist.length} canales encontrados.`);
    textOutput.style.display = 'block';
    textOutput.textContent = playlist
      .map((ch, index) => `${index + 1}. ${ch.name} | ${ch.groupTitle} | ${ch.url}`)
      .join('\n');
    
    if (isMobile) {
      setStatus(`✅ ${playlist.length} canales. Toca un canal para reproducir o verifica los links.`);
    } else {
      playVideo(playlist[0].url, 0);
    }
  } else {
    setStatus('⚠️ No se encontraron canales válidos con URLs http:// o https://');
    textOutput.style.display = 'block';
    textOutput.textContent = 'La lista no contiene canales con URLs válidas (http:// o https://).';
  }
}

function populatePlaylist(playlist) {
  playlistEl.innerHTML = '';

  playlist.forEach((item, index) => {
    const channelItem = document.createElement('div');
    channelItem.classList.add('playlist-item');
    
    // Aplicar estado guardado si existe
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
      setStatus(`⚠️ Advertencia: Este canal puede estar offline. Intentando reproducir: ${channel.name}`);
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
        setStatus(`❌ Error: ${channel.name} no disponible. Intenta otro canal.`);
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
          setStatus(`⚠️ Toca play para ver: ${channel ? channel.name : 'el canal'}`);
        });
    });
    
    currentHls.on(Hls.Events.ERROR, function(event, data) {
      console.error('HLS error:', data);
      if (data.fatal) {
        switch (data.type) {
          case Hls.ErrorTypes.NETWORK_ERROR:
            setStatus(`❌ Error de red: ${channel.name} - Canal offline o sin conexión`);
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
        setStatus(`❌ Error: ${channel.name} no disponible. Puede estar offline.`);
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
  
  try {
    localStorage.removeItem('m3u_playlist');
  } catch (e) {
    console.warn('No se pudo limpiar localStorage:', e);
  }
}

function buyProduct(productName) {
  const phoneNumber = '593967597240';
  const message = `Hola, estoy interesado en comprar ${productName}`;
  const whatsappURL = `https://wa.me/${phoneNumber}?text=${encodeURIComponent(message)}`;
  
  if (isMobile) {
    window.location.href = whatsappURL;
  } else {
    window.open(whatsappURL, '_blank', 'noopener,noreferrer');
  }
}

// Carrusel de anuncios (solo desktop)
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

// Cargar última playlist al iniciar
window.addEventListener('load', () => {
  try {
    const savedPlaylist = localStorage.getItem('m3u_playlist');
    if (savedPlaylist) {
      currentPlaylist = JSON.parse(savedPlaylist);
      populatePlaylist(currentPlaylist);
      setStatus(`✅ ${currentPlaylist.length} canales cargados desde caché.`);
    }
  } catch (e) {
    console.warn('No se pudo cargar playlist guardada:', e);
  }
});

// Prevenir scroll automático al reproducir en iOS
if (isIOS) {
  player.addEventListener('play', function(e) {
    e.preventDefault();
  }, false);
}

// Cleanup al salir
window.addEventListener('beforeunload', function() {
  if (currentHls) {
    currentHls.destroy();
  }
});