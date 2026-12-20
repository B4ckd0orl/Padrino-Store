# Changelog — Padrino Store

Cada release de GitHub usa este archivo como cuerpo (`body`) del release.
El diálogo de actualización en la app lo parsea y muestra como lista.

**Formato:** una línea por cambio. El CI toma todo lo que hay bajo
"Próxima release" hasta "## Archivo" y lo publica como notas del release.

---

## Próxima release

- ACTUALIZACIÓN OFICIAL — PADRINO STORE
- Arreglado el fallo que dejaba las descargas sin enlace: una espera que se agotaba mientras la captura arrancaba cancelaba la descarga entera. Ahora la página se abre y el escaneo sigue, aunque la consola tarde en arrancar la captura.
- La captura del enlace dispone ahora de 5 minutos en todas las rutas (antes 3 en una de ellas): la página puede tardar en mostrar su botón de descarga. Y si se agota el tiempo, se avisa de que la página puede seguir con su cuenta atrás.
- Un segundo intento de descarga ya encuentra la página del juego: un enlace que la tienda ya había visto se daba por viejo, y ningún reintento volvía a empezar.
- Nuevo "Servicio de descarga" en Ajustes: conecta tu cuenta de Real-Debrid, TorBox o Premiumize y los enlaces bloqueados se preparan en los servidores del servicio. La descarga empieza sin abrir el navegador ni esperar la captura.
- La tienda ya no se retrasa al moverte por las listas: ordenar por juegos instalados hacía un trabajo enorme por cada comparación sobre los 4.688 títulos.
- Cuando la interfaz se detiene, el registro guarda ahora cuánto estuvo parada: sirve para decir qué la frena y arreglarlo de una vez.
- La interfaz ya no se queda detenida detrás del reproductor de vídeo: cada fotograma esperaba su turno en el candado del reproductor, y una decodificación ocupada lo retenía todo. Un fotograma o una lectura de estado que no puede entrar, salta y sigue al siguiente.

## Archivo

El historial de versiones anteriores vive en las releases de GitHub
(https://github.com/B4ckd0orl/Padrino-Store/releases).
