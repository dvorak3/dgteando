# Instrucciones para agentes

- No ejecutar `git add` ni `git commit`, salvo que el usuario lo pida expresamente.
- Tocar solo los archivos incluidos en el encargo actual.
- Al terminar, ejecutar `npm run verificar` y el tsc filtrado (`node --test tests/proyecto.test.js`); el resultado filtrado debe salir vacío.
- Respetar las capas descritas en `ARQUITECTURA.md` y no invertir sus dependencias.
- No usar `extends` ni `class`.
- Cuando una dependencia pueda cambiar, inyectar una función lectora y consultar el valor vigente al usarlo.
- Resolver decisiones de bajo nivel sin preguntar: elegir la opción que conserve el comportamiento existente.
- No ejecutar `scripts/aplicar_flags.js` ni realizar cambios contra el Supabase real.
- No inventar el contenido de archivos que no se han leído; inspeccionarlos antes de basar cambios en ellos.
