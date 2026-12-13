# Changelog — Padrino Store

Cada release de GitHub usa este archivo como cuerpo (`body`) del release.
El diálogo de actualización en la app lo parsea y muestra como lista.

**Formato:** una línea por cambio. El CI toma todo lo que hay bajo
"Próxima release" hasta "## Archivo" y lo publica como notas del release.

---

## Próxima release

- Implementado: servicios debrid (Real-Debrid, AllDebrid, TorBox y Premiumize) en Ajustes → Descargas. Con tu clave API, la tienda le pide al servicio un enlace directo para los hosts lentos (VikingFile, AkiraBox, 1fichier, MediaFire, Datanodes, Buzzheavier, Archive.org, GoFile y más según el servicio) y descarga desde sus servidores; si no hay clave o el servicio dice que no, la descarga sigue por el enlace de siempre. La clave se escribe con el teclado o se lee de un padrino-debrid.txt en un pendrive, y un botón comprueba de quién es.
- Corregido: GTA VI — el enlace de VikingFile lleva el nombre del archivo con espacios y la captura lo cortaba a mitad, así que la descarga nunca empezaba; ahora se ensambla completo y arranca.
- Corregido: 524 ediciones de juegos (341 PS4 y 183 PS5, como la PS4 de Minecraft o las gemelas de ASTRO BOT) salían como "Sin fuente de descarga": el fichero de enlaces que la v1.53 les borró por error está restaurado.
- Implementado: 4 comprobaciones automáticas nuevas para la captura del navegador de la consola: nombre con espacios tal cual, con \u0020, ya codificado con %20 y prosa después del nombre.
- Comprobado: la tienda se revisó entera contra la v1.50 — 0 juegos retirados, 51 nuevos y el motor de descargas sin cambios de comportamiento.

## Archivo

El historial de versiones anteriores vive en las releases de GitHub
(https://github.com/B4ckd0orl/Padrino-Store/releases).
