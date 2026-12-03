# Changelog — Padrino Store

Cada release de GitHub usa este archivo como cuerpo (`body`) del release.
El diálogo de actualización en la app lo parsea y muestra como lista.

**Formato:** una línea por cambio. El CI toma todo lo que hay bajo
"Próxima release" hasta "## Archivo" y lo publica como notas del release.

---

## Próxima release

- Nuevo: 50 juegos y ediciones nuevos con sus enlaces exFAT y FPKG, y 254 enlaces nuevos en 61 juegos que ya estaban en la tienda.
- Corregido: GTA VI se descarga ahora como el resto de juegos: se abre VikingFile en el navegador de la consola, se captura su enlace y empieza.
- Corregido: los vaults de VikingFile que abrían su tercer espejo (vik1ngf1le.online) ya no fallan al capturar el enlace; el soporte funciona también en el payload nativo de la consola.
- Implementado: importación de enlaces más robusta: reintentos automáticos ante errores 429/503 y conservación del ID de título real de cada archivo (4 juegos).

## Archivo

El historial de versiones anteriores vive en las releases de GitHub
(https://github.com/B4ckd0orl/Padrino-Store/releases).
