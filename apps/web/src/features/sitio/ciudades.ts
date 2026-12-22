/* Búsqueda de representantes por ciudad (22/12/2026). Las zonas de Kirón se describen por estado, así que una ciudad se
   traduce a su estado (y a la región con la que aparece en la zona: "Península de Yucatán", "Área Metropolitana").
   Índice estático de las ciudades principales de cada estado; se afina cuando Kirón mande las ciudades por representante. */

const CIUDADES: Record<string, readonly string[]> = {
  Aguascalientes: ["Aguascalientes", "Calvillo", "Jesús María", "Pabellón de Arteaga", "Rincón de Romos"],
  "Baja California": ["Tijuana", "Mexicali", "Ensenada", "Tecate", "Rosarito", "San Quintín"],
  "Baja California Sur": ["La Paz", "Los Cabos", "Cabo San Lucas", "San José del Cabo", "Ciudad Constitución", "Loreto", "Guerrero Negro"],
  Campeche: ["Campeche", "Ciudad del Carmen", "Champotón", "Escárcega", "Calkiní"],
  Chiapas: ["Tuxtla Gutiérrez", "Tapachula", "San Cristóbal de las Casas", "Comitán", "Palenque", "Villaflores", "Pijijiapan"],
  Chihuahua: ["Chihuahua", "Ciudad Juárez", "Delicias", "Cuauhtémoc", "Parral", "Nuevo Casas Grandes", "Camargo", "Jiménez"],
  "Ciudad de México": ["CDMX", "Coyoacán", "Tlalpan", "Xochimilco", "Iztapalapa", "Gustavo A. Madero", "Álvaro Obregón", "Benito Juárez", "Cuauhtémoc", "Miguel Hidalgo", "Azcapotzalco", "Tláhuac", "Milpa Alta"],
  Coahuila: ["Saltillo", "Torreón", "Monclova", "Piedras Negras", "Ciudad Acuña", "Sabinas", "San Pedro"],
  Colima: ["Colima", "Manzanillo", "Tecomán", "Villa de Álvarez", "Armería"],
  Durango: ["Durango", "Gómez Palacio", "Lerdo", "Santiago Papasquiaro", "Guadalupe Victoria"],
  "Estado de México": ["Toluca", "Metepec", "Naucalpan", "Tlalnepantla", "Ecatepec", "Nezahualcóyotl", "Texcoco", "Cuautitlán Izcalli", "Atizapán", "Huixquilucan", "Chalco", "Valle de Bravo", "Atlacomulco", "Tenancingo", "Zumpango", "Tecámac", "Edomex"],
  Guanajuato: ["León", "Guanajuato", "Irapuato", "Celaya", "Salamanca", "San Miguel de Allende", "Dolores Hidalgo", "Silao", "Pénjamo", "Acámbaro", "San Francisco del Rincón"],
  Guerrero: ["Chilpancingo", "Acapulco", "Iguala", "Zihuatanejo", "Taxco", "Altamirano", "Tlapa"],
  Hidalgo: ["Pachuca", "Tulancingo", "Tula", "Huejutla", "Tizayuca", "Ixmiquilpan", "Apan", "Actopan"],
  Jalisco: ["Guadalajara", "Zapopan", "Tlaquepaque", "Tonalá", "Tlajomulco", "Puerto Vallarta", "Tepatitlán", "Lagos de Moreno", "Ciudad Guzmán", "Arandas", "Ocotlán", "Autlán", "San Juan de los Lagos", "Encarnación de Díaz", "Ameca"],
  Michoacán: ["Morelia", "Uruapan", "Zamora", "Apatzingán", "Lázaro Cárdenas", "Pátzcuaro", "Sahuayo", "Zitácuaro", "La Piedad", "Hidalgo"],
  Morelos: ["Cuernavaca", "Cuautla", "Jiutepec", "Yautepec", "Temixco", "Jojutla"],
  Nayarit: ["Tepic", "Bahía de Banderas", "Santiago Ixcuintla", "Compostela", "Acaponeta", "Tuxpan"],
  "Nuevo León": ["Monterrey", "San Pedro Garza García", "Guadalupe", "San Nicolás de los Garza", "Apodaca", "Santa Catarina", "Escobedo", "Linares", "Montemorelos", "Sabinas Hidalgo", "Cadereyta"],
  Oaxaca: ["Oaxaca", "Salina Cruz", "Juchitán", "Tuxtepec", "Puerto Escondido", "Huatulco", "Huajuapan", "Pinotepa Nacional", "Tehuantepec"],
  Puebla: ["Puebla", "Tehuacán", "Atlixco", "San Martín Texmelucan", "Teziutlán", "Cholula", "Huauchinango", "Izúcar de Matamoros", "Tecamachalco"],
  Querétaro: ["Querétaro", "San Juan del Río", "Corregidora", "El Marqués", "Tequisquiapan", "Cadereyta de Montes", "Jalpan"],
  "Quintana Roo": ["Cancún", "Chetumal", "Playa del Carmen", "Cozumel", "Tulum", "Felipe Carrillo Puerto", "Bacalar", "Isla Mujeres"],
  "San Luis Potosí": ["San Luis Potosí", "Ciudad Valles", "Matehuala", "Rioverde", "Soledad de Graciano Sánchez", "Tamazunchale"],
  Sinaloa: ["Culiacán", "Mazatlán", "Los Mochis", "Guasave", "Guamúchil", "Navolato", "Escuinapa"],
  Sonora: ["Hermosillo", "Ciudad Obregón", "Nogales", "Navojoa", "Guaymas", "San Luis Río Colorado", "Caborca", "Agua Prieta", "Huatabampo"],
  Tabasco: ["Villahermosa", "Cárdenas", "Comalcalco", "Huimanguillo", "Macuspana", "Tenosique", "Paraíso"],
  Tamaulipas: ["Ciudad Victoria", "Tampico", "Reynosa", "Matamoros", "Nuevo Laredo", "Ciudad Madero", "Altamira", "Ciudad Mante"],
  Tlaxcala: ["Tlaxcala", "Apizaco", "Huamantla", "Chiautempan", "Calpulalpan", "Zacatelco"],
  Veracruz: ["Xalapa", "Veracruz", "Boca del Río", "Coatzacoalcos", "Córdoba", "Orizaba", "Poza Rica", "Tuxpan", "Minatitlán", "Martínez de la Torre", "San Andrés Tuxtla", "Papantla", "Tierra Blanca", "Pánuco"],
  Yucatán: ["Mérida", "Valladolid", "Tizimín", "Progreso", "Motul", "Ticul", "Umán"],
  Zacatecas: ["Zacatecas", "Fresnillo", "Guadalupe", "Jerez", "Río Grande", "Sombrerete"],
};

/* Cómo aparece cada estado en el texto de las zonas cuando no se nombra tal cual. */
const ALIAS: Record<string, readonly string[]> = {
  "Ciudad de México": ["ciudad de mexico", "area metropolitana"],
  "Estado de México": ["area metropolitana", "toluca"],
  "Quintana Roo": ["peninsula de yucatan"],
  Yucatán: ["peninsula de yucatan"],
  Campeche: ["peninsula de yucatan"],
};

export const normal = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

/* Estados cuyo nombre o alguna de sus ciudades empieza con lo escrito (desde 3 letras). */
const estadosDe = (q: string): string[] => {
  if (q.length < 3) return [];
  return Object.entries(CIUDADES)
    .filter(([estado, ciudades]) => normal(estado).startsWith(q) || ciudades.some((c) => normal(c).startsWith(q)))
    .map(([estado]) => estado);
};

/* ¿La zona (su texto de estados) atiende lo que se buscó, sea estado, región o ciudad? */
export const zonaCoincide = (estadosZona: string, busqueda: string): boolean => {
  const q = normal(busqueda);
  if (!q) return true;
  const z = normal(estadosZona);
  if (z.includes(q)) return true;
  return estadosDe(q).some((e) => z.includes(normal(e)) || (ALIAS[e] ?? []).some((a) => z.includes(a)));
};

/* Ciudad escrita completa: "Cancún · Quintana Roo", para explicar por qué aparece esa zona. null si no es una ciudad única. */
export const ciudadEncontrada = (busqueda: string): string | null => {
  const q = normal(busqueda);
  if (!q) return null;
  const hits = Object.entries(CIUDADES).flatMap(([estado, ciudades]) => ciudades.filter((c) => normal(c) === q && normal(estado) !== q).map((c) => `${c} · ${estado}`));
  return hits.length === 1 ? hits[0]! : null;
};
