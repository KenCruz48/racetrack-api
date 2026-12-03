// RACE-68: textos de los roles de RaceTrack para la administración de usuarios.
export const ROLE_LABEL = {
  corredor: 'Corredor',
  organizador: 'Organizador',
}

export const ROLE_PERMISSIONS = {
  corredor: 'Corredor: se inscribe en carreras y consulta clasificaciones. No accede a la administración.',
  organizador: 'Organizador: accede al panel de organización y gestiona carreras, categorías, resultados, usuarios y roles.',
}
