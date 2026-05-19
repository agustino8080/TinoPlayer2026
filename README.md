# 📺 M3U Player Pro

Reproductor M3U profesional para IPTV con verificador de links integrado.

## ✨ Características

- ✅ Reproductor M3U/M3U8 completo
- ✅ Soporte HTTP y HTTPS
- ✅ Verificador de links automático
- ✅ PWA instalable (funciona offline)
- ✅ Responsive (móvil, tablet, desktop)
- ✅ Persistencia de datos (localStorage)
- ✅ Soporte HLS nativo en iOS/Safari
- ✅ Interfaz moderna con glassmorphism

## 🚀 Instalación

### Opción 1: Servidor local (testing)

```bash
# Con Python 3
python -m http.server 8000

# Con PHP
php -S localhost:8000

# Con Node.js (http-server)
npx http-server -p 8000
```

Luego abre: `http://localhost:8000`

### Opción 2: Hosting HTTPS (producción)

Sube los archivos a:
- **Netlify** (gratis, HTTPS automático)
- **Vercel** (gratis, HTTPS automático)
- **GitHub Pages** (gratis, HTTPS automático)
- **Firebase Hosting** (gratis, HTTPS automático)

**⚠️ Importante:** Para PWA necesitas HTTPS obligatoriamente.

## 📖 Uso

1. Abre la aplicación
2. Ingresa URL M3U o selecciona archivo local
3. Click en "🚀 Cargar Lista M3U"
4. (Opcional) Click en "🔍 Verificar Links" para comprobar disponibilidad
5. Selecciona un canal de la lista
6. ¡Disfruta!

## 🔧 Tecnologías

- HTML5 + CSS3
- JavaScript Vanilla (ES6+)
- HLS.js (streaming)
- Service Workers (PWA)
- LocalStorage (persistencia)

## 👨‍💻 Desarrollador

**Agustín Pizarro**  
Guayaquil, Ecuador 🇪🇨

## 📄 Licencia

MIT License - Uso libre