# Changelog — Padrino Store

Cada release de GitHub usa este archivo como cuerpo (`body`) del release.
El diálogo de actualización en la app lo parsea y muestra como lista.

**Formato:** una línea por cambio. El CI toma todo lo que hay bajo
"Próxima release" hasta "## Archivo" y lo publica como notas del release.

---

## Próxima release

- ACTUALIZACIÓN DE CORRECCIÓN DE ERRORES — PADRINO STORE
- Si algo fallaba en una pantalla —al dibujarla o al recibir una página—, la app se cerraba sin avisar: ahora la pantalla se vuelve a dibujar sola y el fallo queda anotado en el log de la app.
- Al navegar por el navegador de una descarga, un fallo del mando, de la página o al cerrarla ya no cierra la app: el fallo se descarta y queda anotado en el log.
- Si la consola no abría el navegador para una descarga, no pasaba nada visible: ahora el diálogo ofrece escribir el enlace del archivo a mano.

## Archivo

El historial de versiones anteriores vive en las releases de GitHub
(https://github.com/B4ckd0orl/Padrino-Store/releases).

La release v1.85 llegó a publicarse y se retiró después: hoy no queda tag
ni release con ese número (por eso el salto de v1.84 a v1.86).
