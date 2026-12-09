// Preguntas de la trivia. Este archivo vive SOLO en el servidor:
// los celulares nunca reciben el campo "correct" hasta que termina el tiempo.
// correct = índice de la opción correcta (0 = A, 1 = B, 2 = C, 3 = D).

module.exports = [
  {
    text: '¿Por qué ley están relacionadas la diferencia de potencial, intensidad y resistencia eléctrica?',
    options: ['Ley de Kirchhoff', 'Ley de Faraday', 'Ley de Ohm', 'Ley de Joule'],
    correct: 2,
  },
  {
    text: 'En la comparación entre un circuito hidráulico y un circuito eléctrico, ¿qué elemento sería el equivalente a la bomba de circulación?',
    options: ['La resistencia eléctrica', 'El generador de corriente', 'El interruptor', 'El conductor eléctrico'],
    correct: 1,
  },
  {
    text: '¿Cuántos conductores tiene un cable armado subterráneo tetrapolar?',
    options: ['2 conductores', '3 conductores', '5 conductores', '4 conductores'],
    correct: 3,
  },
  {
    text: '¿Cuántas posiciones de trabajo tiene un contactor y cuáles son?',
    options: [
      '3 posiciones: abierto, cerrado y neutro',
      '2 posiciones: estable o en reposo e inestable',
      '2 posiciones: manual y automático',
      '4 posiciones: abierto, cerrado, activado y desactivado',
    ],
    correct: 1,
  },
  {
    text: 'Según el protocolo de aterramiento AMMANN, ¿cuántos componentes conforman la puesta a tierra y cuántas figuras geométricas forman?',
    options: ['5 componentes y 1 triángulo', '8 componentes y 3 triángulos', '7 componentes y 2 triángulos', '6 componentes y 2 cuadrados'],
    correct: 2,
  },
  {
    text: '¿Cuál es el valor máximo que debe registrar la medición de resistencia de puesta a tierra de una planta AMMANN?',
    options: ['Menor a 8 ohm', 'Menor a 15 ohm', 'Menor a 20 ohm', 'Menor a 5 ohm'],
    correct: 0,
  },
  {
    text: '¿Con cuántas tensiones nos encontramos al abrir el tablero principal de la planta y cómo las diferenciamos?',
    options: [
      'Con 2 tensiones, diferenciadas por su intensidad',
      'Con 4 tensiones, diferenciadas por su frecuencia',
      'Con 3 tensiones, diferenciadas por los colores',
      'Con 5 tensiones, diferenciadas por su ubicación',
    ],
    correct: 2,
  },
  {
    text: '¿Qué dos condiciones deben cumplirse para que sea correcta la secuencia de encendido del quemador?',
    options: [
      'Que esté activado el ventilador y la bomba de combustible',
      'Que se cumplan las dos cadenas de seguridad: planta y combustible',
      'Que la temperatura del tambor sea la adecuada y exista presión de aire',
      'Que estén habilitados el tablero principal y el quemador',
    ],
    correct: 1,
  },
  {
    text: 'Al iniciar el barrido del quemador, en muchos casos aparece el mensaje «Error global indefinido». ¿A qué hace referencia este error?',
    options: [
      'A una falla en el motor del ventilador',
      'A una presión de aire insuficiente',
      'A una falla en la comunicación del tablero',
      'A que la llama piloto no enciende',
    ],
    correct: 3,
  },
  {
    text: '¿Cuál es la presión mínima de atomización en el circuito neumático del quemador y dónde se verifica?',
    options: [
      '2,5 bar, en el manómetro de la bomba de combustible',
      '1 bar, en el regulador de presión principal',
      '1,5 bar, en el reloj del presostato a través de un pulsador testigo',
      '3 bar, en el manómetro del compresor',
    ],
    correct: 2,
  },
];
