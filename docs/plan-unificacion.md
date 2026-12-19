# Revisión DaniVet vs FreelanceVet y plan para una sola app

Fecha: 19-12-2026. Estado: etapas A, B y C publicadas en FreelanceVet 0.5.0; etapa D en 2.0.0.
Decisiones de Isaac: la versión abierta es FreelanceVet; DaniVet es de Dani, que aún no la usa; especialidades: nefrología, anestesia, dermatología y cardiología.

## 1. Qué encontré

- **FreelanceVet nació de DaniVet 1.4.0** (25-10-2026) y DaniVet no ha cambiado desde entonces. No hay ningún archivo que
  exista solo en DaniVet: todo lo de DaniVet está en FreelanceVet, salvo las piezas de domicilio que se reemplazaron.
- **Lo que FreelanceVet agregó** (módulos nuevos): clínicas y sus montos, ruta del día con mapa, etapa IRIS (nefrología),
  sincronización cifrada con Google Drive, ajustes de inicio y mapa.
- **Lo que FreelanceVet cambió de DaniVet** (52 archivos distintos, la mayoría con 1 a 5 líneas): sobre todo la agenda.
  En DaniVet una cita tiene dirección del tutor, indicaciones de acceso y minutos de traslado; en FreelanceVet tiene clínica.
  El resto son textos ("visita" → "cita"), nombres e identificadores.
- **Los datos son compatibles:** el esquema de FreelanceVet es el de DaniVet más campos y tablas opcionales. Una ficha de
  DaniVet se puede leer con el código de FreelanceVet sin migración.
- **Lo que no puede cambiar:** cada app tiene sus propios identificadores internos (base de datos, cifrado y formato de
  respaldo: `vetcasa` en DaniVet, `freelancevet` en FreelanceVet). Ambas viven en el mismo dominio (`isgrom1.github.io`),
  así que esos nombres separados son los que impiden que una vea los datos de la otra. Si se cambian, los datos y respaldos
  existentes quedan ilegibles.

Conclusión: no hace falta reescribir nada. Unirlas es devolver el modo domicilio al código de FreelanceVet como módulo
opcional y dejar que cada instalación elija qué módulos usa.

## 2. Propuesta: un código, varias instalaciones

1. **Un solo código** (en el repositorio FreelanceVet, que ya contiene todo).
2. **Identidad por instalación:** al compilar se elige la identidad (nombre visible, base de datos, cifrado, respaldo,
   archivo de sincronización). DaniVet se sigue compilando con `vetcasa` y FreelanceVet con `freelancevet`. Las direcciones
   web no cambian, así que nadie reinstala nada ni pierde datos.
3. **Perfil de trabajo dentro de la app** (Ajustes › Mi forma de trabajar):
   - Dónde atiendes: a domicilio, en clínicas o ambas.
   - Especialidad: general, nefrología (activa la etapa IRIS), y más adelante otras.
   - Las pestañas y campos se muestran según el perfil: con "domicilio" aparecen dirección del tutor y traslados en la cita;
     con "clínicas" aparecen clínicas, montos y cobro mensual; con "ambas", la cita pregunta dónde es.
4. **Valores por defecto que no cambian nada:** una cuenta existente de FreelanceVet arranca con "en clínicas + nefrología"
   (lo de Pauli queda idéntico) y una de DaniVet con "a domicilio" (queda idéntica). El perfil solo se pregunta al crear
   una cuenta nueva.
5. **Versión abierta para más colegas:** la misma app, con el perfil preguntado al inicio. Puede ser la propia FreelanceVet
   o una tercera dirección con otro nombre (decisión pendiente, ver 4).

## 3. Etapas, cada una publicable por separado

| Etapa | Qué se hace | Qué nota quien la usa |
|---|---|---|
| A | Identidad por instalación y perfil guardado con los valores por defecto. Pruebas que comparan pantallas antes y después. | Nada. |
| B | Modo domicilio de vuelta como módulo (dirección y traslados en la cita, ruta desde las direcciones de los tutores). | Nada, salvo que lo active. |
| C | Ajustes › Mi forma de trabajar, y pregunta del perfil al crear una cuenta nueva. | Una opción nueva en Ajustes. |
| D | DaniVet se compila desde este código con su identidad y perfil domicilio. Antes: prueba con un respaldo real de DaniVet. | Novedades de FreelanceVet (sincronización, montos) si las activa. |
| E | Mejoras para uso amplio: selector de contexto (clínica o domicilio) y vista semanal. | Funciones nuevas. |
| F | Piloto con 10 a 20 colegas. Cobro, solo más adelante y con autorización de Isaac. | — |

Reglas en todas las etapas: ninguna migración incompatible (solo campos opcionales), ningún cambio a los identificadores,
publicar FreelanceVet y DaniVet solo con las 4 pruebas en verde, y no tocar la configuración de Google.

## 4. Decisiones pendientes de Isaac

1. **Nombre y dirección de la versión abierta:** ¿FreelanceVet tal cual, o un nombre nuevo en otra dirección?
   (DaniVet y FreelanceVet siguen igual en ambos casos.)
2. **DaniVet:** ¿quién la usa hoy? Antes de la etapa D conviene un respaldo de esos datos.
3. **Especialidades** que valga la pena preparar después de nefrología (por ejemplo anestesia, dermatología, cardiología).
