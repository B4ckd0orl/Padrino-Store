# Changelog — Padrino Store

Cada release de GitHub usa este archivo como cuerpo (`body`) del release.
El diálogo de actualización en la app lo parsea y muestra como lista.

**Formato:** una línea por cambio. El CI toma todo lo que hay bajo
"Próxima release" hasta "## Archivo" y lo publica como notas del release.

---

## Próxima release

- ACTUALIZACIÓN OFICIAL — PADRINO STORE
- Arreglado el fallo de "al querer descargar no se abre el enlace": la verificación ya no puede agotar su tiempo esperando y abortar antes de abrir la página. El enlace del juego se abre siempre, y si algo falla se abre igual para que pegues el enlace a mano.
- Arreglado el fallo de "a veces no se captura el enlace": el margen para que aparezca el fichero sube de 20 a 60 segundos, y un escaneo que se reinicia ya no empieza de cero, que era lo que daba por viejo el enlace y lo dejaba fuera para siempre.
- Una red lenta ya no desbarata la captura: los avisos de "tiempo agotado" ya no se cuentan como rechazos que la cancelaban antes de tiempo.
- La verificación de enlaces pasa por el turno de red de la tienda: las descargas que van en segundo plano ya no la dejan sin leer hasta que se le agote el tiempo.
- Si el DNS de tu red no encuentra los servidores de descarga, la tienda los resuelve sola por DNS alternativo (DNS-over-HTTPS), igual que ya hacía con las imágenes: la descarga arranca en vez de quedarse en el intento.
- Call of Duty: Modern Warfare 4 (PS5) ya está en la tienda, con su portada oficial, su sinopsis y su descarga por navegador con enlace de Vikingfile.

## Archivo

El historial de versiones anteriores vive en las releases de GitHub
(https://github.com/B4ckd0orl/Padrino-Store/releases).
