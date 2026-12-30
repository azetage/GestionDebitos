import fs from 'fs';
import readline from 'readline'
import ExcelJS from 'exceljs';
import { db_debitos,db_vistaDebitos } from '../config/db.js';
import path from 'path';
import Organismos from '../models/Organismos.js';
import DebitosTotalesAux from '../models/DebitosTotalesAux.js';
import { DBFFile } from 'dbffile';
import { writeFile } from 'fs/promises';
import { BIGINT, INTEGER, NUMBER, Op, Sequelize} from "sequelize";
import PdfPrinter from 'pdfmake';
import axios from "axios";
import { PDFDocument } from "pdf-lib";
import { differenceInCalendarISOWeekYearsWithOptions } from 'date-fns/fp';
import { Console } from 'console';





//////////////////////////////////////////////////
////////////////////////////// VARIABLES GLOBALES
//////////////////////////////////////////////////

global.globalDatosSinAgrup= ""
global.globalDatosAgrup= ""

global.GlobalenviosOrganismo= ""
global.Globalperiodo=""
global.Globalsigla=""

global.wfecha= ""
global.ultimoDia= ""

//////////////////////////////////////////////////
////////////////////////////// FUNCIONES AUXILIARES
//////////////////////////////////////////////////

// funcion devuelve ruta de descarga
function obtenerRutaDescargas(){
    // const home = os.homedir();
    // return path.join(home,'Descargas');
    return 'public/descargas'
}

async function ConsultarOrganismos(){
    let organismos = await Organismos.findAll({
      where: { FORMA: 'AUTOMATICA' },
      order: [['REGISTRA', 'ASC']]
    })
    
    
    return organismos
}

function primerDiaDelMes(fecha) {
  return new Date(fecha.getFullYear(), fecha.getMonth(), 1)
}

function ultimoDiaDelMes(fecha) {
  return new Date(fecha.getFullYear(), fecha.getMonth() + 1, 0)
}

//funcion devuelve string con 128 caracteres fijos
function a128Caracteres(str) {
  // Si es más largo, corta a 128
  str = str.slice(0, 128);
  // Si es más corto, rellena con espacios al final
  return str.padEnd(128, " ");
}

function a188Caracteres(str) {
  // Si es más largo, corta a 188
  str = str.slice(0, 188);
  // Si es más corto, rellena con espacios al final
  return str.padEnd(188, " ");
}


//////////////////////////////////////////////////
//////////////////////////////FUNCIONES  
//////////////////////////////////////////////////

const generarDebitos = async (codigo_debito, periodo, sigla)=>{

    
   
    console.log("DATOS DE ENTRADA : codigo debito "+ codigo_debito+" periodo :" +periodo + typeof periodo)

    const [anio, mes] = periodo.split("-").map(Number);

    // Primer día del mes
    const primerDia = new Date(anio, mes - 1, 1);

  // Último día del mes
    const ultimoDia = new Date(anio, mes, 0);

    // GlobalenviosOrganismo= codigo_debito
    // Globalsigla= sigla
    Globalperiodo=periodo;

    console.log("primerDia", primerDia); // 2026-07-01T...
    console.log("ultimoDia", ultimoDia);
    console.log(primerDia.toISOString().split('T')[0]) // 'YYYY-MM-DD'))
    console.log(ultimoDia.toISOString().split('T')[0]) // 'YYYY-MM-DD'))

    // Array con Objeto de consulta Debitos
    let datos 
    // Acumuladores de Monto Total Generado por Operatoria

    let totalFonavi= 0
    let totalPlanes = 0
    let totalOperatoria2=0

//////////////////////////////////////////////////
////////////////////////////// DEBITOS FONAVI
// //////////////////////////////////////////////////

      const datosfonavi = await db_debitos.query(
      `SELECT * FROM VISTA_ENVIODEBITOS 
             WHERE COD_DEB = :codigoDebito
             AND LEN(NRO_AGENTE) > 1
             AND FEC_ENVIO <= :ultimodiaSQL 
             AND FEC_VTO >= :primerdiaSQL
             ORDER BY NRO_AGENTE ASC`,
        {
          replacements: {
            codigoDebito: codigo_debito,
            ultimodiaSQL: ultimoDia.toISOString().split('T')[0], // 'YYYY-MM-DD'
            primerdiaSQL: primerDia.toISOString().split('T')[0]
          },
          type: db_debitos.QueryTypes.SELECT
        }
      );

    //Mapeo Datos ViviendaFonavi
        datos = datosfonavi.map(item   => { 
          const suma = item.MTO_CUO+item.MTO_ADIC+item.MTO_DEUDA
          totalFonavi += suma
          return {
                      FECHA:      primerDia.toISOString().split('T')[0],
                      OPERATORIA: 'ADJUD',
                      COD:        item.COD,
                      COD_DEB:    codigo_debito,
                      SIGLA:      sigla,
                      SUCURSAL:   item.SUCURSAL, 
                      NRO_AGENTE: item.NRO_AGENTE,
                      DNI_DESC:   item.DNI_DESC,
                      CUIL:       item.CUIL ? item.CUIL: null,
                      APEYNOM:    item.APEYNOM,                                
                      MTO_CUO:    suma,                            
                      cantidad:   1,
                      FECHA_VTO:  item.FEC_VTO
                  }
          }
        )
  // respuesta de consulta.
    console.log(" CONSULTA FONAVI          [" + datosfonavi.length + "]     MONTO: " + totalFonavi.toLocaleString('es-AR', {style: 'currency',currency: 'ARS',minimumFractionDigits: 2}))

// //////////////////////////////////////////////////
// //////////////////////////////DEBITOS PLANES
// //////////////////////////////////////////////////


// consulta Envio Planes
    let datosPlanes = await db_debitos.query(
        `SELECT * FROM VISTA_ENVIOPLANES 
        WHERE COD_DEB = :codigoDebito
        AND TIPO_PLAN = 'C'
        --AND CONF_PLAN <= :ultimodiaSQL
        --AND VTO_PLAN >=  :primerdiaSQL
       -- ORDER BY N_TARJETA ASC`,
        {
          replacements: {
            codigoDebito: codigo_debito,
            primerdiaSQL:     primerDia.toISOString().split('T')[0],           // 'YYYY-MM-DD'
            ultimodiaSQL: ultimoDia.toISOString().split('T')[0] // 'YYYY-MM-DD'
          },
          type: db_debitos.QueryTypes.SELECT
        }
      );

//Mapeo Datos Operatoria Planes 
    let datos1 = datosPlanes.map(item   => {
        const suma = item.MTO_CUO + item.MTO_ADIC + item.INT_CUO
        totalPlanes += suma
        return {

          
                      FECHA:      primerDia.toISOString().split('T')[0],
                      OPERATORIA: 'ADJUD',
                      COD:        item.COD,
                      COD_DEB:    codigo_debito,
                      SIGLA:      sigla,
                      SUCURSAL:   item.SUCURSAL,     
                      NRO_AGENTE: item.N_TARJETA,
                      DNI_DESC:   item.DNI_DESC,
                      CUIL:       item.CUIL ? item.CUIL:null,
                      APEYNOM:    item.APEYNOM,                                
                      MTO_CUO:    suma,                            
                      cantidad:   1,  // ← contador de registros,
                      FECHA_VTO:  item.VTO_PLAN

        }
      }
    )
  // respuesta de la consulta Planes        
    console.log(" CONSULTA PLANES          [" + datos1.length + "]     MONTO: "+totalPlanes.toLocaleString('es-AR', {style: 'currency',currency: 'ARS',minimumFractionDigits: 2}))
    
    //Agregar Elementos de consulta debitos Planes en array Datos
    datos.push(...datos1)


// //////////////////////////////////////////////////
// ////////////////////////////// DEBITOS OPERATORIAS2
// //////////////////////////////////////////////////

// consulta Operatorias2
   let datosOperatorias2 = await db_vistaDebitos.query(
    `EXEC obtenerDebitos @anio=:anio, @mes=:mes, @cod_deb=:codigoDebito`,
    {
        replacements: {
            codigoDebito: codigo_debito,
            anio: anio,           // año (2025)
            mes:  mes           // mes (1-12)
        },
        type: db_vistaDebitos.QueryTypes.SELECT
    }
);

// Mapeo de datos de Operatorias 2
    const datos2 = datosOperatorias2.map(item=>{
        totalOperatoria2 += item.imp_cuota
        let nro_agente
        let sucursal = 0

        if(codigo_debito==11){
          sucursal = Number(item.agente_debito? item.agente_debito.slice(0, 4): 0)
          nro_agente = Number(item.agente_debito.slice(4))
        }
        else{
          nro_agente =  item.agente_debito
          sucursal =    item.sucursal
        }
        return{
                              
                FECHA:      primerDia.toISOString().split('T')[0],
                OPERATORIA: item.operatoria,
                COD:        item.codigo,
                COD_DEB:    codigo_debito,
                SIGLA:      sigla,
                SUCURSAL:   sucursal,
                NRO_AGENTE: nro_agente,
                DNI_DESC:   item.dni,
                CUIL:       item.CUIL ? item.CUIL:null,
                APEYNOM:    item.nombre,                                
                MTO_CUO:    item.imp_cuota,                            
                cantidad:   1,  // ← contador de registros
                FECHA_VTO:  item.fecha

                        }

        })
    //respuesta de la consulta de debitos de Operatorias2
    console.log(" CONSULTA OPERATORIAS2    [" + datos2.length + "]     MONTO: " + totalOperatoria2.toLocaleString('es-AR', {style: 'currency',currency: 'ARS',minimumFractionDigits: 2}))
    
    // agregar elemntos de la consulta de operatorias a array datos
    datos.push(...datos2) 

//    datos.forEach(item => {
//     item.NRO_AGENTE = Number(item.NRO_AGENTE);
//     item.COD        = Number(item.COD);
//     item.COD_DEB    = Number(item.COD_DEB);

//     item.CUIL       = item.CUIL ? Number(item.CUIL) : null;
//     item.DNI_DESC   = item.DNI_DESC ? Number(item.DNI_DESC) : null;

//     const monto = parseFloat(item.MTO_CUO);
//     item.MTO_CUO = isNaN(monto) ? 0 : Number(monto.toFixed(2));
// });

// const agentes = datos.map(d => d.NRO_AGENTE);

// if (codigo_debito == 17) {
// console.log ("·········································································")
//   console.log ("CODIGO DEBITO 17 - CARGANDO CUIL DESDE DEBITOS_TOTAL")
// const resultados = await db_debitos.query(
//   `SELECT nro_agente, cuil
//    FROM Debitos.dbo.DEBITOS_TOTAL
//    WHERE TRY_CONVERT(BIGINT, nro_agente) IN (:agentes)
//    AND cod_deb = :codigoDebito`,
//   {
//     replacements: { agentes, codigoDebito: codigo_debito },
//     type: db_debitos.QueryTypes.SELECT
//   }
// );

//    const mapaCuil = {};
//    resultados.forEach(r => {
//    mapaCuil[r.nro_agente] = r.cuil;
//  });
// datos = datos.map(item => ({
//   ...item,
//   CUIL: mapaCuil[item.NRO_AGENTE] || null
// }));




//   // await db_debitos.query( `EXEC dbo.CargarCuil`,
//     //   {
//     //     transaction: t,
//     //     type: db_debitos.QueryTypes.SELECT
//     //   }
//     // );


// }
//     const sinagrupar= datos    
//     const MontoTotalSinAgrupar= totalFonavi+totalPlanes+totalOperatoria2
    
//     console.log("-".repeat(68))
//     console.log(" CANT REG SIN AGRUPAR    [" +datos.length+ "]     MONTO: " + MontoTotalSinAgrupar.toLocaleString('es-AR', {style: 'currency',currency: 'ARS',minimumFractionDigits: 2}) )   
       
// return {MontoTotalSinAgrupar,sinagrupar}
const enteroONull = valor => {
  if (valor == null || String(valor).trim() === '') return null;

  const numero = Number(valor);
  return Number.isSafeInteger(numero) ? numero : null;
};

const normalizarCuil = valor => {
  const texto = String(valor ?? '').replace(/\s/g, '');

  // Acepta 11 dígitos, con o sin guiones. Descarta ceros y vacíos.
  if (!/^[1-9]\d-?\d{8}-?\d$/.test(texto)) return null;

  return Number(texto.replace(/-/g, ''));
};

const esJudiciales = Number(codigo_debito) === 17;

for (const item of datos) {
  item.NRO_AGENTE = enteroONull(item.NRO_AGENTE);
  item.COD        = Number(item.COD);
  item.COD_DEB    = Number(item.COD_DEB);
  item.DNI_DESC   = enteroONull(item.DNI_DESC);
  item.CUIL       = esJudiciales
    ? normalizarCuil(item.CUIL)
    : enteroONull(item.CUIL);

  const monto = parseFloat(item.MTO_CUO);
  item.MTO_CUO = Number.isFinite(monto) ? Number(monto.toFixed(2)) : 0;
}

if (esJudiciales) {
  const agentes = [...new Set(
    datos
      .map(item => item.NRO_AGENTE)
      .filter(agente => agente !== null)
  )];

  const cuilesPorAgente = new Map();

  if (agentes.length > 0) {
    const [filas] = await db_debitos.query(
      `SELECT DISTINCT
          TRY_CONVERT(BIGINT, d.nro_agente) AS agente,
          d.cuil AS cuil
       FROM Debitos.dbo.DEBITOS_TOTAL AS d
       WHERE d.cod_deb = :codigoDebito
         AND TRY_CONVERT(BIGINT, d.nro_agente) IN (:agentes)`,
      {
        replacements: { codigoDebito: 17, agentes }
      }
    );

    for (const fila of filas) {
      const agente = Number(fila.agente);

      // Un conjunto vacío indica que el agente existe en la tabla.
      if (!cuilesPorAgente.has(agente)) {
        cuilesPorAgente.set(agente, new Set());
      }

      const cuil = normalizarCuil(fila.cuil);
      if (cuil !== null) {
        cuilesPorAgente.get(agente).add(cuil);
      }
    }
  }

  const resumen = {
    desdeTabla: 0,
    desdeOrigen: 0,
    sinCoincidencia: 0,
    sinCuilEnTabla: 0,
    conConflicto: 0
  };

  for (const item of datos) {
    const cuiles = cuilesPorAgente.get(item.NRO_AGENTE);

    if (cuiles?.size === 1) {
      [item.CUIL] = cuiles;
      resumen.desdeTabla++;
    } else if (cuiles && cuiles.size > 1) {
      // El agente tiene dos o más CUIL distintos en DEBITOS_TOTAL.
      item.CUIL = null;
      resumen.conConflicto++;
    } else if (item.CUIL !== null) {
      // La tabla no aportó un CUIL. Se conserva el que ya traía el registro.
      resumen.desdeOrigen++;
    } else if (cuiles) {
      resumen.sinCuilEnTabla++;
    } else {
      resumen.sinCoincidencia++;
    }
  }

  console.log('Cruce de CUIL de Judiciales (cantidad de registros)');
  console.table([resumen]);
}

const sinagrupar = datos;
const MontoTotalSinAgrupar = totalFonavi + totalPlanes + totalOperatoria2;

const montoFormateado = MontoTotalSinAgrupar.toLocaleString('es-AR', {
  style: 'currency',
  currency: 'ARS',
  minimumFractionDigits: 2
});

console.log('-'.repeat(68));
console.log(
  `CANT REG SIN AGRUPAR [${sinagrupar.length}] MONTO: ${montoFormateado}`
);

return { MontoTotalSinAgrupar, sinagrupar };
}

////////////////////////////////////////////////////////////////////////////////////////////////////
//////////////////////////////AGRUPA POR CODIGO DEBITO
////////////////////////////////////////////////////////////////////////////////////////////////////
function agruparPorNroAgente(datosSinAgrupar) {

    if (!datosSinAgrupar || datosSinAgrupar.length === 0) {
        return { datosAgrupados: [], MontoTotalAgrupados: 0 };
    }

    console.log("datos sin agrupar:", JSON.stringify(datosSinAgrupar[0]));

    const codigo_debito = String(datosSinAgrupar[0].COD_DEB);
    const codigosAgrupar = ['25','7','11','48','55','5','17'];

    let agrupados = {};

    if (codigosAgrupar.includes(codigo_debito)) {

        agrupados = datosSinAgrupar.reduce((acc, item) => {

            const key = item.NRO_AGENTE;

            if (!acc[key]) {
                acc[key] = {
                    FECHA: item.FECHA,
                    OPERATORIA: item.OPERATORIA,
                    COD: item.COD,
                    COD_DEB: item.COD_DEB,
                    SIGLA: item.SIGLA,
                    SUCURSAL: item.SUCURSAL,
                    NRO_AGENTE: item.NRO_AGENTE,
                    DNI_DESC: item.DNI_DESC,
                    CUIL: item.CUIL,
                    APEYNOM: item.APEYNOM,
                    MTO_CUO: 0,
                    cantidad: 0,
                    FECHA_VTO: item.FECHA_VTO
                };
            }

            acc[key].MTO_CUO += Number(item.MTO_CUO) || 0;
            acc[key].cantidad++;

            return acc;

        }, {});
    } else {
        // si no agrupa, transforma array en objeto temporal
        agrupados = Object.fromEntries(
            datosSinAgrupar.map((x, i) => [i, x])
        );
    }

   

    const datosAgrupados = Object.values(agrupados);

    const MontoTotalAgrupados =
        datosAgrupados.reduce((acc, x) => acc + x.MTO_CUO, 0);

    return { datosAgrupados, MontoTotalAgrupados };
}    

////////////////////////////////////////////////////////////////////////////////////////////////////
////////////////////////////// CAMBIO DE MAPEO DE DATOS SEGUN ORGANISMO
////////////////////////////////////////////////////////////////////////////////////////////////////

 function MapearSegunOrganismo(datos) {

    if (['2', '8'].includes(datos[0]?.COD_DEB)) {
        datos = datos.map(item => ({
            FECHA: item.FECHA,
            OPERATORIA: item.OPERATORIA,
            COD: item.COD,
            COD_DEB: item.COD_DEB,
            SIGLA: item.SIGLA,
            SUCURSAL: item.SUCURSAL,
            NRO_AGENTE: item.DNI_DESC,
            DNI_DESC: item.DNI_DESC,
            CUIL: item.CUIL? item.CUIL : null,
            APEYNOM: item.APEYNOM,
            MTO_CUO: item.MTO_CUO,
            cantidad: 1,
            FECHA_VTO: item.FECHA_VTO
        }));
    }

    return datos;
}
////////////////////////////////////////////////////////////////////////////////////////////////////
//////////////////////////////CONSULTAR DEBITOS
////////////////////////////////////////////////////////////////////////////////////////////////////
const consultarDebitos = async (req,res)=>{
  console.log("FUNCION CONSULTA DEBITOS")
     
  let [codigo_debito, sigla] = req.query.enviosOrganismo.split('|');
  let periodo =       req.query.enviosPeriodo
  console.log("CODIGO DEBITO: "+codigo_debito+" SIGLA: "+sigla+" PERIODO: "+periodo)  
  
  let {sinagrupar,MontoTotalSinAgrupar} = await generarDebitos(codigo_debito,periodo,sigla)
  let {datosAgrupados,MontoTotalAgrupados}=  agruparPorNroAgente(sinagrupar)
  const datos = MapearSegunOrganismo(datosAgrupados)
 
  globalDatosSinAgrup =   sinagrupar
  globalDatosAgrup    =   datos

  const { datosConGastos, montoConGastos } = gastoAdministrativo(datos);
  
  const codigo = Number(datos[0].COD_DEB)

  let grabados= await consultaGrabados()
        return res.render('main/enviodebitos', {
            pagina :    "ENVIO DEBITOS",
            datos:      datos? datos:null,
            Organismos: await ConsultarOrganismos(),
            Reg_SinAgrup: sinagrupar.length,
            total_SinAgrup: MontoTotalSinAgrupar.toLocaleString('es-AR', {style: 'currency',currency: 'ARS',minimumFractionDigits: 2}),
            Total_Agrup: ([11,34,37,51].includes(codigo)? montoConGastos: MontoTotalSinAgrupar).toLocaleString('es-AR', {style: 'currency',currency: 'ARS',minimumFractionDigits: 2}),
            Reg_Agrup:   datos.length,
            tablaAux :  grabados
            
            })

}

// const seleccionarGrabados = async (req, res) => {
//   let [codigo_debito, sigla] = req.query.enviosOrganismo.split('|');
//   GlobalenviosOrganismo = codigo_debito;
//   Globalsigla = sigla;
//   const Organismos = await ConsultarOrganismos();
//   const tablaAux = await consultaGrabados();

//   return res.render('main/enviodebitos', {
//     pagina: "ENVIO DEBITOS",
//     Organismos,
//     tablaAux,
//     selecion: `COD DEB: ${GlobalenviosOrganismo} - SIGLA: ${Globalsigla}`
//   });
// };



const generarExcel = async (req, res) => {
    console.log("DATOS DE ENTRADA : codigo debito "+ codigo_debito+" periodo :" +periodo+ "//" + typeof periodo)

    const [anio, mes] = periodo.split("-").map(Number);

    // Primer día del mes
    const primerDia = new Date(anio, mes - 1, 1);

  // Último día del mes
    const ultimoDia = new Date(anio, mes, 0);

    // GlobalenviosOrganismo= codigo_debito
    // Globalsigla= sigla
    Globalperiodo=periodo;

    console.log("primerDia", primerDia); // 2026-07-01T...
    console.log("ultimoDia", ultimoDia);
    console.log(primerDia.toISOString().split('T')[0]) // 'YYYY-MM-DD'))
    console.log(ultimoDia.toISOString().split('T')[0]) // 'YYYY-MM-DD'))
    const cod_deb = req.query.cod_deb;
    const fecha = req.query.fecha;

    console.log(cod_deb, fecha);

   let datos = await DebitosTotalesAux.findAll({
    where: { COD_DEB: cod_deb, FECHA: fecha }
});
  
datos.forEach(item => {
    item.NRO_AGENTE = Number(item.NRO_AGENTE);
    item.COD        = Number(item.COD);
    item.COD_DEB    = Number(item.COD_DEB);

    item.CUIL       = item.CUIL ? Number(item.CUIL) : null;
    item.DNI_DESC   = item.DNI_DESC ? Number(item.DNI_DESC) : null;

    const monto = parseFloat(item.MTO_CUO);
    item.MTO_CUO = isNaN(monto) ? 0 : Number(monto.toFixed(2));
});


    //crear archivo excel
    const workbook= new ExcelJS.Workbook();
    const worksheet= workbook.addWorksheet("Debitos - "+Globalsigla);
    //crear columnas de la hoja1
    worksheet.columns = [
    { header: 'FECHA',      key: 'FECHA',width: 15, style: { numFmt: 'dd/mm/yyyy', alignment: { horizontal: 'center' } } },
    { header: 'OPERATORIA', key: 'OPERATORIA',width: 15, style: { alignment: { horizontal: 'center' } } },
    { header: 'CODIGO',     key: 'COD',width: 10, style: { numFmt: '0',alignment: { horizontal: 'center' } }},
    { header: 'CODIGO DEBITO', key: 'COD_DEB',width: 10,style: {numFmt: '0', alignment: { horizontal: 'center' } }  },
    { header: 'SIGLA',      key: 'SIGLA',width: 10,style: { alignment: { horizontal: 'center' } }  },
    { header: 'SUCURSAL',   key: 'SUCURSAL',width: 10,style: { numFmt: '0',alignment: { horizontal: 'center' } }  },
    { header: 'NRO AGENTE', key: 'NRO_AGENTE',width: 10,style: {numFmt: '0', alignment: { horizontal: 'center' } }  },
    { header: 'DNI',        key: 'DNI_DESC',width: 15, style: { numFmt: '0',alignment: { horizontal: 'center' } }  },
    { header: 'APELLIDO Y NOMBRE', key: 'APEYNOM',width: 40 },
    { header: 'MONTO CUOTA', key: 'MTO_CUO',width: 15 ,style: { numFmt: '"$"#,##0.00', alignment: { horizontal: 'right' } } },
    { header: 'CANT',       key: 'cantidad', style: { numFmt: '0', alignment: { horizontal: 'center' } } }
    ];

    //agregar Filas
    datos.forEach(item=>{   worksheet.addRow(item)  })
    //guardar archivo
    const ruta = path.join(obtenerRutaDescargas(),`Debitos ${Globalsigla}.xls`)
    await workbook.xlsx.writeFile(ruta);
    console.log(`excel generado: ${ruta}`)
    //generar archivo descargable en el Navegador web
    res.download(ruta, `Debitos ${Globalsigla} - ${Globalperiodo} .xls`,

            (err) => {
                if (err) {
                    console.error('Error al descargar el archivo:', err);
                    res.status(500).send('Hubo un problema al descargar el archivo');
                }
            })
            
}


async function generarExcelFormateado (req,res,cod_deb,fecha){
    
    
   let Aux = await DebitosTotalesAux.findAll({where:{COD_DEB: cod_deb,FECHA: fecha }})
   let {datosAgrupados: datos, MontoTotalAgrupados: monto} = agruparPorNroAgente(Aux)
   let datosconGastos = gastoAdministrativo(datos)

   console.log(datos[0])
   
    //crear archivo excel
    const workbook= new ExcelJS.Workbook();
    const worksheet= workbook.addWorksheet("Envios_CodigoDeb"+cod_deb+"_" +fecha );
    
    /////////////////////////////////////////////////////////////////////
    /////     EXCEL FORMATO UNCA : CORREGIDO
    /////////////////////////////////////////////////////////////////////

    if(['5'].includes(cod_deb)){
        //crear columnas de la hoja1
        worksheet.columns = [
            { header: 'numero legajo',    key: 'NRO_AGENTE',      width: 15,  style: { numFmt: '0',alignment: { horizontal: 'center' } }  },
            { header: '',                 key: 'DNI_DESC',        width: 10,  style: { numFmt: '0',alignment: { horizontal: 'center' } }  },
            { header: 'apellido y nombre',key: 'APEYNOM',         width: 45,  style: { alignment: { horizontal: 'left' } }  },
            { header: '',                 key: 'DNI_DESC',        width: 10,  style: { numFmt: '0',alignment: { horizontal: 'center' } }  },
            { header: 'importe',          key: 'MTO_CUO',         width: 15,  style: { numFmt: '#,##0.00', alignment: { horizontal: 'right' } } },  
            ];
            //numFmt: '#,##0.00',
        // agregar filas con CODIGO fijo en 257
      datos.forEach(item => {
        const fecha = new Date(item.FECHA);
        
        const periodo = (fecha.getMonth() +2) + '' + fecha.getFullYear();

        worksheet.addRow({
            NRO_AGENTE: item.NRO_AGENTE,
            DNI_DESC: "",
            APEYNOM: item.APEYNOM,
            DNI_DESC: "",
            MTO_CUO: item.MTO_CUO,
        });
    });
    }



    
    /////////////////////////////////////////////////////////////////////
    /////     EXCEL FORMATO DIO / EDU= CORREGIDO
    /////////////////////////////////////////////////////////////////////
    let codigoAuxiliar 

    if (['2'].includes(cod_deb)){ codigoAuxiliar = '257'} 
    if (['8'].includes(cod_deb)){ codigoAuxiliar = '4721'}
    
    if(['2','8'].includes(cod_deb)){
        //crear columnas de la hoja1
        worksheet.columns = [
            { header: 'CODIGO',         key: 'CODAUX',   width: 10,  style: {   numFmt: '0',alignment: { horizontal: 'center' } }  },
            { header: 'DOCUMENTO',      key: 'NRO_AGENTE', width: 15,  style: {   numFmt: '0',alignment: { horizontal: 'center',} }  },
            { header: 'SEXO',           key: 'SEXO',     width: 10,  style: {   alignment: { horizontal: 'center' } }  },
            { header: 'FECHA',          key: 'FECHA',    width: 15,  style: {   numFmt: 'mm/yyyy', alignment: { horizontal: 'center' } } },
            { header: 'IMPORTE',        key: 'MTO_CUO',  width: 15,  style: {   numFmt: '0.00', alignment: { horizontal: 'right' } } },  
            { header: 'NUMERO CREDITO', key: 'CODIGO',   width: 15,  style: {   numFmt: '0',alignment: { horizontal: 'center' } }  },
            { header: 'NUMERO CUOTA',   key: 'CUOTA',    width: 15,  style: {   numFmt: '0',alignment: { horizontal: 'center' } }  },
        ];
        // agregar filas con CODIGO fijo en 257
      datos.sort((a, b) => Number(a.NRO_AGENTE) - Number(b.NRO_AGENTE));  
      datos.forEach(item => {
        const fecha = new Date(item.FECHA);
        
        const periodo = (fecha.getMonth() +1) + '' + fecha.getFullYear();

        worksheet.addRow({
            CODAUX: codigoAuxiliar,
            NRO_AGENTE: Number(item.NRO_AGENTE),  
            SEXO: " * ",
            FECHA: periodo,
            MTO_CUO: item.MTO_CUO,
            CODIGO: item.COD
        });
    });
    }

    /////////////////////////////////////////////////////////////////////
    /////EXCEL FORMATO CAP / SEN
    /////////////////////////////////////////////////////////////////////

     if(['7','55'].includes(cod_deb)){
       let label=""
       const fecha = new Date(datos[0].FECHA).toISOString().split('T')[0];
       const periodo = (fecha.getMonth() + 1) + '/' + fecha.getFullYear();
      

       console.log("PERIODO: "+periodo + '//////////' +fecha)

        if(['7'].includes(cod_deb)){
          label= "Mun. Capital"
      }else if (['55'].includes(cod_deb)){
          label= "Camara Senadores"
      }

        //crear columnas de la hoja1
        worksheet.columns = [
            { header: 'Nº Agente',          key: 'NRO_AGENTE',      width: 10,  style: { alignment: { horizontal: 'center' } }  },
            { header: 'Nombre y Apellido',  key: 'APEYNOM',width: 40 },
            { header: 'Nº Doc',             key: 'DNI_DESC',    width: 15,  style: { alignment: { horizontal: 'center' } }  },
            //{ header: 'Monto Cuota',        key: 'MTO_CUO',     width: 15,  style: {  alignment: { horizontal: 'right' } } },
            { header: 'Monto Cuota',        key: 'MTO_CUO',     width: 15,  style: { numFmt: '#,##0.00', alignment: { horizontal: 'right' } } },
            
        ];

        worksheet.insertRow(1, []);
        worksheet.insertRow(2, []);
        worksheet.insertRow(3, []);
        worksheet.insertRow(4, ['Instituto Provincial de la Vivienda - Catamarca']);
        worksheet.mergeCells('A4:D4');
        worksheet.getCell('A4').font = { bold: true, size: 14 };
        worksheet.getCell('A4').alignment = { horizontal: 'center' };
        worksheet.insertRow(5, []);
        worksheet.insertRow(6, []);
        worksheet.insertRow(7, [`DEBITOS ENVIADOS EN EL PERIODO: ${periodo}`]);
        worksheet.mergeCells('A7:D7');
        worksheet.getCell('A7').font = { bold: false, size: 14 };
        worksheet.getCell('A7').alignment = { horizontal: 'center' };
        worksheet.insertRow(8, []); // fila vacía
        worksheet.insertRow(9, []); // fila vacía
        worksheet.insertRow(10, [label]);
        worksheet.mergeCells('A10:D10');
        worksheet.getCell('A10').font = { bold: true, size: 10 };
        worksheet.getCell('A10').alignment = { horizontal: 'center' };
        worksheet.insertRow(11, []); // fila vacía

        
        

        let total = 0;
        // agregar filas
        datos.forEach(item => { 
          total += item.MTO_CUO;
          worksheet.addRow(item);
        });

        // calcular última fila (dejando una fila en blanco antes del total)
        const ultimaFila = worksheet.lastRow.number + 2;

        // insertar fila vacía
        worksheet.insertRow(ultimaFila, []);

        // 🔹 TEXTO "TOTAL" (columnas A a C combinadas)
        worksheet.mergeCells(`A${ultimaFila}:C${ultimaFila}`);

        const labelCell = worksheet.getCell(`A${ultimaFila}`);
        labelCell.value = `Cantidad de Registros: ${datos.length}  Monto Total:`;
        labelCell.font = { bold: true, size: 10 };
        labelCell.alignment = { horizontal: 'center' };

        // 🔹 VALOR NUMÉRICO (columna D)
        const totalCell = worksheet.getCell(`D${ultimaFila}`);
        totalCell.value = total;
        totalCell.font = { bold: false };
        totalCell.alignment = { horizontal: 'right' };

        // 💰 FORMATO MONEDA ARGENTINO
        totalCell.numFmt = '"$"#.##0,00';

        // (opcional) línea superior tipo reporte
        totalCell.border = {
          top: { style: 'thin' }
        };
        labelCell.border = {
          top: { style: 'thin' }
        };

        console.log(total);
      }
    /////////////////////////////////////////////////////////////////////
    /////EXCEL FORMATO DIPUTADOS
    /////////////////////////////////////////////////////////////////////

     if(['25'].includes(cod_deb)){
      datos.forEach(item => {
        item.MTO_CUO = Math.round(item.MTO_CUO * 100);
      });

      let label="Camara de Diputados"
      
      const [anio, mes, dia] = datos[0].FECHA.split('-');
      const fecha= new Date(anio, mes - 1, dia);

      const periodo = `${String(fecha.getMonth() + 1).padStart(2, '0')}/${fecha.getFullYear()}`;
     
      const cod = "10"

        //crear columnas de la hoja1
        worksheet.columns = [
            { header: '',        key: 'NRO_AGENTE',      width: 10,  style: { alignment: { horizontal: 'center' } }  },
            { header: '',        key: 'codaux',          width: 15 },
            { header: '',        key: 'FECHA',           width: 15,  style: { alignment: { horizontal: 'center' } }  },
            { header: '',        key: 'cod',             width: 15,  style: { alignment: { horizontal: 'center' } }  },
            { header: '',        key: 'MTO_CUO',         width: 15,  style: { alignment: { horizontal: 'right' } } },
            
        ];

        worksheet.insertRow(1, []);
        worksheet.insertRow(2, []);
        worksheet.insertRow(3, []);
        worksheet.insertRow(4, [label]);
        worksheet.mergeCells('A4:D4');
        worksheet.getCell('A4').font = { bold: false, size: 14 };
        worksheet.getCell('A4').alignment = { horizontal: 'center' };
        worksheet.insertRow(5, []);
        worksheet.insertRow(6, []);
        worksheet.insertRow(7, [`LISTADO DE ENVIO DE DEBITOS`]);
        worksheet.mergeCells('A7:D7');
        worksheet.getCell('A7').font = { bold: true, size: 14 };
        worksheet.getCell('A7').alignment = { horizontal: 'center' };
        worksheet.insertRow(8, []); // fila vacía
        worksheet.insertRow(9, []); // fila vacía
        worksheet.insertRow(10, [label +` ${periodo}`]);
        worksheet.mergeCells('A10:D10');
        worksheet.getCell('A10').font = { bold: true, size: 10 };
        worksheet.getCell('A10').alignment = { horizontal: 'center' };
        worksheet.insertRow(11, []); // fila vacía

        
        
        
        // agregar filas 
        datos.forEach(item=>{  
           worksheet.addRow({
            NRO_AGENTE: item.NRO_AGENTE,
            codaux: "5257",
            FECHA: fecha,
            MTO_CUO: item.MTO_CUO,
            cod: "10"
        });
        })
        
    }

    /////////////////////////////////////////////////////////////////////
    /////EXCEL FORMATO TRIBUNAL DE CUENTAS
    /////////////////////////////////////////////////////////////////////

    if(['4'].includes(cod_deb)){
        //crear columnas de la hoja1
        worksheet.columns = [
            { key: 'NRO_AGENTE',      width: 15,  style: { numFmt: '0',alignment: { horizontal: 'center' } }  },
            { key: 'MTO_CUO',         width: 15,  style: { numFmt: '0.00', alignment: { horizontal: 'right' } } },
            { key: 'PERIODO',         width: 15,  style: {  alignment: { horizontal: 'right' } } },    
            ];
            //numFmt: '#,##0.00',
        // agregar filas con CODIGO fijo en 257
      datos.forEach(item => {
        const fecha = new Date(item.FECHA);
        const periodo = (fecha.getMonth() +1) + '/' + fecha.getFullYear();

        worksheet.addRow({
            NRO_AGENTE: item.NRO_AGENTE,
            MTO_CUO: item.MTO_CUO,
            PERIODO: 'CUOTA IPV '+periodo
        });
    });
    }

 /////////////////////////////////////////////////////////////////////
 /////SI NO SON ESTOS CODIGOS DE DEBITO NO GENERA EL EXCEL
 /////////////////////////////////////////////////////////////////////

    if(!['11','7','55','2','8',"5",'25','4'].includes(cod_deb)){
     return res.render("templates/mensaje", {
      pagina: "DEBITOS",
      mensaje: "¡EL ORGANISMO SELECIONADO NO GENERA ARCHIVO FORMATO EXCEL!",
      ruta: "/main/enviodebitos"
    });
    }
    //guardar archivo
    const ruta = path.join(obtenerRutaDescargas(),`Debitos ${Globalsigla}.xlsx`)
    await workbook.xlsx.writeFile(ruta);
    console.log(`excel generado: ${ruta}`)
    
    //generar archivo descargable en el Navegador web
    res.download(ruta, `Envios_CodigoDebito ${cod_deb}_${fecha} .xlsx`,
        (err) => {
                if (err) {
                    console.error('Error al descargar el archivo:', err);
                    res.status(500).send('Hubo un problema al descargar el archivo');
                }
            })

}
 




async function  cargarArchivo() {
    const fileStream = fs.createReadStream('./uploads/archiveto.txt');

    const rl = readline.createInterface({
        input: fileStream,
        crlfDelay: Infinity

    });
        let datos= []

    for await (const line of rl){
        const registro = {

        fec_vto:    line.slice(24,32),
        cbu:        line.slice(32,40),
        cbu2:       line.slice(40,54),
        nro_agente: line.slice(44,53),
        monto:      line.slice(60,74),
        codigo:     line.slice(74,81)
        }

        datos.push(registro)
    }

}
 
async function generarDbf(req, res,cod_deb,fecha) {
  try {
    if (['17'].includes(cod_deb)) {
      console.log("generarDBF");

      const campos = [
        { name: 'NRO_AGENTE', type: 'C', size: 11 },
        { name: 'CUIL',       type: 'C', size: 11 },
        { name: 'NOMBRE',     type: 'C', size: 30 },

        { name: 'DESCUENTO',  type: 'N', size: 16, decs: 2 },
        { name: 'DESCONTADO', type: 'N', size: 16, decs: 2 },
        { name: 'DISPONIBLE', type: 'N', size: 16, decs: 2 },

        { name: 'CODIGO',     type: 'N', size: 3 },
        { name: 'MES',        type: 'N', size: 2 },
        { name: 'ANIO',       type: 'N', size: 4 },

        
      ];

      // Nombre único
      const nombreArchivo = `Debitos-${cod_deb}-${fecha}-${Date.now()}.dbf`;

      const rutaArchivo = path.join(
        obtenerRutaDescargas(),
        nombreArchivo
      );

      // Borrar si existe
      if (fs.existsSync(rutaArchivo)) {
        fs.unlinkSync(rutaArchivo);
      }

      // Crear DBF
      const dbf = await DBFFile.create(rutaArchivo, campos);
      console.log(`Archivo DBF creado: ${rutaArchivo}`);

      // Obtener datos
      const aux = await DebitosTotalesAux.findAll({
        where: { COD_DEB: cod_deb,FECHA: fecha },
        raw: true
      });

      const { datosAgrupados :datos, MontoTotalAgrupados: monto } = agruparPorNroAgente(aux);

      if (!datos || datos.length === 0) {
        return res.status(404).send("No hay datos para generar el DBF");
      }

      // Mapear datos correctamente
const registros = datos.map(d => {
  const fecha = d.FECHA
    ? new Date(d.FECHA).toISOString().split('T')[0]
    : null;

  console.log('FECHA MAPEO:', fecha);

  return {
    NRO_AGENTE: String(d.NRO_AGENTE ?? ''),
    CUIL:       String(d.CUIL ?? ''),
    NOMBRE:     String(d.APEYNOM ?? ''),

    DESCUENTO:  Number(d.MTO_CUO) || 0,
    DESCONTADO: null,
    DISPONIBLE: null,

    CODIGO: 257,

    MES:  fecha ? Number(fecha.substring(5, 7)) : 0,
    ANIO: fecha ? Number(fecha.substring(0, 4)) : 0
  };
});

      // Insertar registros
      await dbf.appendRecords(registros);
      console.log(`Se agregaron ${registros.length} registros`);

      // Headers descarga
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${nombreArchivo}"`
      );

      // Descargar archivo
      res.download(rutaArchivo, nombreArchivo, (err) => {
        // Eliminar archivo temporal
        fs.unlink(rutaArchivo, () => {});
        if (err) console.error(err);
      });

    }else {
      return res.render("templates/mensaje", {
      pagina: "DEBITOS",
      mensaje: "¡EL ORGANISMO SELECIONADO NO GENERA ARCHIVO FORMATO DBF!",
      ruta: "/main/enviodebitos"
    })}
  
  } catch (error) {
    console.error("Error al generar DBF:", error);
    return res.status(500).send("Error interno al generar el DBF");
  }
}

async function generartxt(req, res,cod_deb,fecha) {
  try {
    if (['48','34','37','11','25','51'].includes(cod_deb)) {
    let Aux = await DebitosTotalesAux.findAll({where:{COD_DEB: cod_deb,FECHA: fecha },raw:true})
    let {datosAgrupados :datos, MontoTotalAgrupados: monto} = agruparPorNroAgente(Aux)
    const   { datosConGastos, montoConGastos } = gastoAdministrativo(datos);
    let totalPesos=0
    datos = datosConGastos  
    datos.map(item   => {
                  totalPesos += item.MTO_CUO}
                )

    console.log("GENERAR TXT\n")
    console.log("========================================")
    console.log(`CODIGO DEBITO: ${cod_deb}  FECHA: ${fecha}  CANTIDAD REGISTROS: ${datos.length}  MONTO TOTAL: ${totalPesos.toLocaleString('es-AR', {style: 'currency',currency: 'ARS',minimumFractionDigits: 2})}`  )
    
    // Fechas 2026-08-01
    
    const [year, month, day] = fecha.split("-").map(Number);

    // Primer día del mes
    const FechaPrimerDia = new Date(year, month-1 , 1);

  // Último día del mes
    const FechaUltimoDia = new Date(year, month, 0);

    Globalperiodo=fecha;

    console.log("primerDia", FechaPrimerDia); // 2026-07-01T...
    console.log("ultimoDia", FechaUltimoDia);
    console.log(FechaPrimerDia.toISOString().split('T')[0]) // 'YYYY-MM-DD'))
    console.log(FechaUltimoDia.toISOString().split('T')[0]) // 'YYYY-MM-DD'))


     const anio = String(year)
     const mes = String(month).padStart(2, "0");
     const dia = String(FechaPrimerDia.getDate()).padStart(2,"0");
     const diaFin = String(FechaUltimoDia.getDate()).padStart(2, "0");
                
     console.log (dia,diaFin,mes,anio)
  
     let filas = []



    //////////////////////////////////////////////////
    ////////////////////////////// TXT CAMARA DIPUTADOS
    //////////////////////////////////////////////////
    if(["25"].includes(cod_deb)){
      filas.push(
                  ...datos.map((obj, index) => {
                    const NRO_AGENTE    = obj.NRO_AGENTE.padStart(11, "0")
                    const CODAUX        = 5257
                    const periodo       = `01${mes}${anio}`
                    const codigo        = "10    "
                    const monto         = String(Math.round(Number(obj.MTO_CUO ?? 0) * 100)).padStart(12, "0");
                    const linea         = NRO_AGENTE +CODAUX+periodo+codigo+monto+"0000000"   
                    return linea + "\n";
                  })
                )
    }


    //////////////////////////////////////////////////
    ////////////////////////////// TXT BANCO NACION
    //////////////////////////////////////////////////

    if(["11"].includes(cod_deb)){
        // Encabezado
        const encabezado = `13155104660048000PE${mes}01${anio}${mes}${diaFin}REE`;

        filas= [a128Caracteres(encabezado) + "\n"];

        // Orden de campos
        const orden = ["SUCURSAL", "NRO_AGENTE", "MTO_CUO"];

        filas.push(
            ...datos.map(obj => {
              let cuenta="CA"
              if( obj.NRO_AGENTE=== "1150050915" ){cuenta="CC"}
                const valoresOrdenados = orden.map(k => {
                if (k === "SUCURSAL") {
                    return String(obj[k] ?? "").padStart(4, "0") + cuenta
                }
                if (k === "NRO_AGENTE") {
                    return String(obj[k] ?? "").padStart(11, "0");
                }
                if (k === "MTO_CUO") {
                    const montoEntero = Math.round(Number(obj[k] ?? 0) * 100); // centavos
                    return String(montoEntero).padStart(15, "0");
                }
                return obj[k] ?? "";
                });

                const fila = "2" + valoresOrdenados.join("");
                return a128Caracteres(fila+"0".repeat(9))+"\n";
            })
        );

        // Pie de Pagina
        const montoRaw = totalPesos ?? 0;               // Si viene null/undefined → 0
        const totalPesosEntero = Math.round(Number(montoRaw) * 100); 
        const cantidad = String(datos.length).padStart(6, "0");
        const ceros = "0".repeat(21);
        const pieStr = "3" + String(totalPesosEntero).padStart(15, "0") + cantidad+ceros;
        const pie = a128Caracteres(pieStr) + "\n";
        filas.push(pie);
    }   

    //////////////////////////////////////////////////
    ////////////////////////////// TXT BANCO SANTIAGO
    //////////////////////////////////////////////////

    if(["34","37"].includes(cod_deb)){
        // Encabezado
        const montoRaw = totalPesos ?? 0;               // Si viene null/undefined → 0
        const totalPesosEntero = Math.round(Number(montoRaw) * 100); 
        const monto=  String(totalPesosEntero).padStart(15, "0")
        const cantidad = String(datos.length).padStart(8, "0");
        // Fechas

        
        const diaInicio= "01"
        
        let tipoCuenta
        let encabezado 
        if(["34"].includes(cod_deb)){
            encabezado= `0848001${cantidad}${monto}`+" ".repeat(157);
            tipoCuenta= "50001"
        }
        else{
            encabezado= `0849001${cantidad}${monto}`+" ".repeat(157);
            tipoCuenta= "30290"
        }

            filas = [a188Caracteres(encabezado) + "\n"];
            // Orden de campos
            const periodovencido= new Date()
            const prefijo= anio+mes+diaInicio+(anio+mes+diaFin).repeat(2)+"0".repeat(22)+String(periodovencido.getFullYear())+String(periodovencido.getMonth()+1)

            const orden = ["MTO_CUO", "COD","NRO_AGENTE"];

           const agentesEspeciales = new Set([
          "710699112", "710699209", "714077170", "714040001",
          "712221587", "714040001","710698404", "794946882"
          ]);

      
        filas.push(...datos.map(obj => {
        const tipoCuentaFila = agentesEspeciales.has(String(obj.NRO_AGENTE))
          ? "30001"
          : tipoCuenta; // Valor por defecto definido previamente

        const valoresOrdenados = orden.map(k => {
          if (k === "MTO_CUO") {
            const montoEntero = Math.round(Number(obj[k] ?? 0) * 100);
            return String(montoEntero).padStart(14, "0");
          }

          if (k === "COD") {
            return String(obj[k] ?? "").padStart(7, "0") + tipoCuentaFila;
          }

          if (k === "NRO_AGENTE") {
            return String(obj[k] ?? "").padStart(17, "0");
          }

          return obj[k] ?? "";
        });

        const fila = prefijo + valoresOrdenados.join("") + " ".repeat(90) + "02";
        return a188Caracteres(fila + "\n");
      }));
    }
    //////////////////////////////////////////////////
    ////////////////////////////// TXT BANCO GALICIA
    //////////////////////////////////////////////////

    if(["48"].includes(cod_deb)){
        const montoRaw = totalPesos ?? 0;               // Si viene null/undefined → 0
        const totalPesosEntero = Math.round(Number(montoRaw) * 100); 
        
        // Encabezado

        const tiporeg = "0001"
        const nroprest = "0037"
        const servicio = "C"
        const fechagen = datos[0].FECHA? new Date(datos[0].FECHA).toISOString().split("T")[0].replaceAll("-", ""): "";
        const idarchivo = "1"
        const origen = "EMPRESA"
        const importetotal = String(totalPesosEntero).padStart(14, "0")
        const cantreg = String(datos.length).padStart(7,"0")
        const espacios = " ".repeat(304)
        const encabezado = tiporeg+nroprest+servicio+fechagen+idarchivo+origen+importetotal+cantreg+espacios
        
        filas= [encabezado + "\n"];

        // body
        filas.push(
                  ...datos.map((obj, index) => {
                    const tiporeg   = "0370";
                    const idcliente = String(obj.COD ?? "").padStart(8, "0");
                    const espacios  = " ".repeat(14)
                    const cbu       = String(obj.NRO_AGENTE ?? "").padStart(26, "0");
                    const coutaipv  = "CUOTAIPV"
                    const fecha1er  = obj.FECHA_VTO? new Date(obj.FECHA_VTO).toISOString().split("T")[0].replaceAll("-", ""): "";
                    const importe   =     String(Math.round(Number(obj.MTO_CUO+25 ?? 0) * 100)).padStart(14, "0");
                    const fecha2do  = "0".repeat(8)
                    const importe2do  = "0".repeat(14)
                    const fecha3ro  = "0".repeat(8)
                    const importe3  = "0".repeat(14)
                    const monedafactura= "0"
                    const motivorechazo= " ".repeat(3)
                    const tipodocumente= "0".repeat(4)
                    const numerodocumento= "0".repeat(11)
                    const nuevaidcliente= " ".repeat(22)  
                    const nuevacbu= "0".repeat(26)
                    const importeminimo= "0".repeat(14)
                    const espacios1= " ".repeat(136)
                    const linea = tiporeg + idcliente + espacios + cbu+ coutaipv +fecha1er+importe + fecha2do+importe2do+fecha3ro+importe3+monedafactura+motivorechazo
                                  +tipodocumente+numerodocumento+ nuevaidcliente+ nuevacbu + importeminimo +espacios1 
                    return linea + "\n";
                  })
                )
              
        // Pie de Pagina
              const tiporeg2="0001"
              const nroprestacion= "0037"
              const espacios304 = " ".repeat(304)
              const Pie =tiporeg2+nroprestacion+servicio+espacios304+fechagen+"1"+origen+importetotal+cantreg+espacios304

              filas.push(Pie)
              }
    //     // Construimos ruta con nombre de archivo .txt
        const ruta = path.join(
            obtenerRutaDescargas(),
            `Debitos ${Globalsigla} - ${Globalperiodo}.txt`
        );

        let datosaux = datos.map(obj => {
        const plain = obj.get ? obj.get({ plain: true }) : obj;
        return Object.values(plain).map(v => String(v ?? "")).join("\t");
        }).join("\n");
        // Escribimos el archivo

        //await writeFile(ruta,'Hola','utf8');
        await writeFile(ruta, (filas?filas:datosaux), 'utf8');
        console.log(`Archivo creado exitosamente: ${ruta}`);
        const nombreArchivo =  cod_deb == 11? 'vvda1e.txt': `Envios_CodigoDebito ${cod_deb}_${fecha}.txt`

        res.download(ruta,nombreArchivo)
  }
  else{
     return res.render("templates/mensaje", {
      pagina: "DEBITOS",
      mensaje: "¡EL ORGANISMO SELECIONADO NO GENERA ARCHIVO FORMATO DBF!",
      ruta: "/main/enviodebitos"
    })
  }
   } catch (err) {
         console.error('Error al escribir el archivo:', err);
   }
}
 




async function grabardatos(req, res) {
  console.log("boton grabar");

  const [anio, mes] = Globalperiodo.split("-").map(Number);

    // Primer día del mes
    const primerDia = new Date(anio, mes - 1, 1);

  // Último día del mes
    const ultimoDia = new Date(anio, mes, 0);

  
  const t = await db_debitos.transaction();

  try {
    let sinagrupar = globalDatosSinAgrup;

    if(!sinagrupar || sinagrupar.length === 0) {
      throw new Error("No se encontraron registros en generarDebitos");
      }

    const inicio = primerDia.toISOString().split('T')[0];
    const final  = ultimoDia.toISOString().split('T')[0];

    // DELETE
    await DebitosTotalesAux.destroy({
      where: {
        COD_DEB: sinagrupar[0].COD_DEB,
        FECHA: {
          [Op.between]: [inicio, final]
        }
      },
    });

    // Fecha a grabar
    const hoy = primerDia.toISOString().split("T")[0];

    sinagrupar = sinagrupar.map(item => ({
        ...item,
        FECHA: hoy
      }));

    // INSERT
    await DebitosTotalesAux.bulkCreate(sinagrupar, {
      transaction: t,
      validate: true
    });

    // await db_debitos.query( `EXEC dbo.CargarCuil`,
    //   {
    //     transaction: t,
    //     type: db_debitos.QueryTypes.SELECT
    //   }
    // );


    // COMMIT
    await t.commit();

    res.render("templates/mensaje", {
      pagina: "DEBITOS GRABADO EN BASE DE DATOS",
      mensaje: "¡ Operación realizada satisfactoriamente!",
      ruta: "/main/enviodebitos"
    });

  } catch (error) {
    // ROLLBACK OBLIGATORIO
    await t.rollback();

    console.error("Error en grabardatos:", error);

    res.status(500).render("templates/mensaje", {
      pagina: "ERROR",
      mensaje: "Ocurrió un error al grabar los débitos",
      ruta: "/main/enviodebitos"
    });
  }
}



function guardarCuil(req,res){
  const id = req.body.id
  const cuil = req.body.cuil
  
  console.log(id +"-"+ cuil)
  const indice = globalDatosSinAgrup.findIndex(item => item.NRO_AGENTE == id);
  
  console.log (globalDatosSinAgrup[indice])
  globalDatosSinAgrup[indice].CUIL = cuil
  console.log (globalDatosSinAgrup[indice])
  
}

async function consultaGrabados() {
  return await DebitosTotalesAux.findAll({
    attributes: [
      'COD_DEB',
      'FECHA',
      'SIGLA',
      [Sequelize.fn('COUNT', Sequelize.col('COD_DEB')), 'REGISTROS'],
      [Sequelize.fn('SUM', Sequelize.col('MTO_CUO')), 'MONTO']
    ],
    group: ['COD_DEB', 'SIGLA', 'FECHA'],
    order: [
      ['FECHA', 'DESC'],
      ['SIGLA', 'ASC'],
      ['COD_DEB','ASC']
    ],
    raw: true
  });
}




async function cierreEjercicio(req,res) {
  try {
    const [result] = await db_debitos.query(`
      INSERT INTO Debitos.dbo.DEBITOS_TOTAL
          (fecha,tipo,cod,cod_deb,sigla,sucursal,nro_agente,cuil,dni_desc,
          apeynom,monto, plazo, pago, NRO)
      SELECT
          FECHA,
          LEFT(OPERATORIA, 10) AS tipo,          -- truncar a 10 chars
          TRY_CAST(COD AS INT) AS cod,           -- string a int
          TRY_CAST(COD_DEB AS INT) AS cod_deb,   -- string a int
          LEFT(SIGLA, 3) AS sigla,               -- truncar a 3 chars
          TRY_CAST(SUCURSAL AS INT) AS sucursal, -- string a inttotalPesos
          LEFT(NRO_AGENTE, 25) AS nro_agente,    -- truncar a 25 chars
          NULL AS cuil,                          -- no viene de Aux
          TRY_CAST(DNI_DESC AS INT) AS dni_desc, -- string a int
          LEFT(APEYNOM, 35) AS apeynom,          -- truncar a 35 chars
          MTO_CUO AS monto,                      -- decimal ok
          TRY_CAST(cantidad AS INT) AS plazo,    -- mapear cantidad a plazo
          NULL AS pago,                          -- no viene de Aux
          0 AS NRO                               -- valor por defecto
      FROM Debitos.dbo.DebitosTotalesAux;
    `);
     // Paso 3: responder al cliente
    res.render("templates/mensaje", {
      pagina: "DEBITOS GRABADO EN BASE DE DATOS",
      mensaje: "¡ Operacion Realizada Satisfactoriamente!",
      ruta: "/main/enviodebitos"
    })
   
  } catch (err) {
    console.error("Error en cierreEjercicio:", err);

  }
}



async function reportePDFBasico(req, res) {

console.log('URL:', req.originalUrl);
console.log('QUERY:', req.query);
console.log('BODY:', req.body);
    const cod_deb = req.query.cod_deb;
    const fecha = req.query.fecha;

    const fonts = {
    Helvetica: {
      normal: 'Helvetica',
      bold: 'Helvetica-Bold',
      italics: 'Helvetica-Oblique',
      bolditalics: 'Helvetica-BoldOblique'
    }
  };

  const printer = new PdfPrinter(fonts);
  
  try {
    // Obtener datos
    const Aux = await DebitosTotalesAux.findAll({
      where: { COD_DEB: cod_deb, FECHA: fecha }
    });
    
    if (!Aux || Aux.length === 0) {
      return res.status(404).send("No se encontraron datos");
    }
const {
    datosAgrupados,
    MontoTotalAgrupados
} = agruparPorNroAgente(Aux);

    let totalPesos=0
    let datos= datosAgrupados
    datos.map(item   => {
                  totalPesos += item.MTO_CUO}
                )
    

    if (!datos || datos.length === 0) {
      return res.status(404).send("No hay datos válidos");
    }

    // Encabezados y datos simples
    const encabezados = ["FECHA","OPERATORIA","COD","COD_DEB","SIGLA","SUCURSAL","NRO_AGENTE","DNI_DESC","APEYNOM","MTO_CUO"];
   
    const cuerpoTabla = datos.map(fila => 
      encabezados.map(encabezado => fila[encabezado]?.toString() || '')
    );

    const docDefinition = {
      content: [
        { 
          text: `DEBITOS IPV  `, 
          style: 'header' 
        },
        { 
          text: `ORGANISMO :${datos[0].SIGLA} FECHA: ${datos[0].FECHA}`, 
          style: 'subheader' 
        },
        '\n',
        {
          table: {
            headerRows: 1,
            widths: ['auto', 'auto', 'auto', 'auto', 'auto', 'auto', 'auto', 'auto', '*', 'auto'],
            body: [
              encabezados.map(encabezado => ({ text: encabezado, style: 'tableHeader' })),
              ...cuerpoTabla
            ]
          }
        },"\n\n",
        {text: `Registros: ${datos.length} - Totales: ${totalPesos.toLocaleString('es-AR', { 
        style: 'currency', 
        currency: 'ARS', 
        minimumFractionDigits: 2,
        
        })}`,
        style: 'totalLine',
        fontSize: 18,
        alignment: 'right', 
        bold: true

        }
      ],
      styles: {
        header: { fontSize: 16, bold: true, alignment: 'center', margin: [0, 0, 0, 10] },
        subheader: { fontSize: 10, alignment: 'center', margin: [0, 0, 0, 10] },
        tableHeader: { bold: true, fontSize: 10, fillColor: '#eeeeee' }
      },
      defaultStyle: { fontSize: 9, font: 'Helvetica' },
      pageOrientation: 'landscape'
    ,
    
      // 👇 PIE DE PÁGINA
      footer: function (currentPage, pageCount) {
        return {
          columns: [
            { 
              text: `INSTITUTO PROVINCIAL DE LA VIVIENDA - CATAMARCA - ORGANISMO: ${datos[0].SIGLA} PERIODO : ${datos[0].FECHA}`, 
              alignment: 'left', 
              fontSize: 8, 
              margin: [20, 0, 0, 0] ,
              bold: true
            },
            { 
              text: `Numero de Registros: ${datos.length} - TOTALES: ${totalPesos.toLocaleString('es-AR', {style: 'currency',currency: 'ARS',minimumFractionDigits: 2})} //  Página ${currentPage} de ${pageCount}`, 
              alignment: 'right', 
              fontSize: 8, 
              margin: [0, 0, 20, 0] ,
              bold: true
            }
          ]
        };
      }
    };

    const pdfDoc = printer.createPdfKitDocument(docDefinition);
    
    // Configurar headers para descarga
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const fileName = `Reporte_${timestamp}.pdf`;
    
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
    
    // Pipe directamente a la respuesta
    pdfDoc.pipe(res);
    pdfDoc.end();

    // Esperar a que termine de generarse el PDF
    await new Promise((resolve, reject) => {
      pdfDoc.on('end', () => {
        console.log("PDF generado exitosamente");
        resolve();
      });
      pdfDoc.on('error', (error) => {
        console.error("Error al generar PDF:", error);
        reject(error);
      });
    });
    
  } catch (error) {
    console.error("Error al generar PDF:", error);
    if (!res.headersSent) {
      return res.status(500).send("Error interno del servidor");
    }
  }
}



const paginainicio= async (req,res)=> {
    return res.render('main/index', {
         pagina : "GESTION DEBITOS",

         })

}
 




const debitosindex = async (req,res)=>{

    let Organismos = await ConsultarOrganismos();
    let grabados= await consultaGrabados()
    return res.render('main/enviodebitos', {
        pagina : "ENVIO DEBITOS",
        datos: null,
        Organismos,
        tablaAux : grabados
        })

}


const ReporteBancoSantiago = async (rreq, res,cod_deb, fecha) => {
    console.log("reporteBSE_SUELDO");
    console.log("cod_deb:", cod_deb);
    console.log("fecha:", fecha);
    

    try {
        const response = await axios.get(
          'http://54.94.40.190/jasperserver/rest_v2/reports/Reports/Debitos/Envios/BSE/BSENotaEnvio.pdf',
          {
              auth: {
                  username: 'jasperadmin',
                  password: 'WNIVpb1Cgcx=',
              },
              responseType: 'arraybuffer',
              params: {
                  codigoenvio: cod_deb,
                  fecha: fecha
              }
          }
      );

        // 👇 Headers CLAVE
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", "inline; filename=reporte.pdf");
        res.setHeader("Content-Length", response.data.length);

        return res.send(response.data);

    } catch (error) {
    const data = error.response?.data;

    if (data) {
        const mensaje = Buffer.from(data).toString("utf-8");
        console.error("ERROR JASPER:", mensaje);
    }

    return res.status(500).json({
        error: "No se pudo generar el reporte"
    });
}
};


const ReporteBancoNacion = async (req, res, cod_deb, fecha) => {

    console.log("reporteBNA");
    console.log("cod_deb:", cod_deb);
    console.log("fecha:", fecha);

    try {

        // =====================================================
        // AUTENTICACIÓN BASIC PARA JASPERSERVER
        // =====================================================

        const credentials = Buffer
            .from('jasperadmin:WNIVpb1Cgcx=')
            .toString('base64');

        const headers = {
            Authorization: `Basic ${credentials}`
        };

        console.log("Authorization:", `Basic ${credentials}`);

        // =====================================================
        // GENERAR LOS DOS REPORTES EN PARALELO
        // =====================================================

        const [notaRes, debitosRes] = await Promise.all([

            // -------------------------------------------------
            // NOTA BANCO NACIÓN
            // -------------------------------------------------

            axios.get(
                'http://54.94.40.190/jasperserver/rest_v2/reports/Reports/Debitos/Envios/NACION/BNANotaEnvios.pdf',
                {
                    headers: headers,
                    responseType: 'arraybuffer',
                    params: {
                        codigodebito: Number(cod_deb),
                        fecha: fecha
                    }
                }
            ),

            // -------------------------------------------------
            // REPORTE DE DÉBITOS
            // -------------------------------------------------

            axios.get(
                'http://54.94.40.190/jasperserver/rest_v2/reports/Reports/Debitos/Envios/NACION/BNAReporteDebitos.pdf',
                {
                    headers: headers,
                    responseType: 'arraybuffer',
                    params: {
                        fecha: fecha
                    }
                }
            )

        ]);

        console.log("STATUS NOTA:", notaRes.status);
        console.log("CONTENT TYPE NOTA:", notaRes.headers['content-type']);

        console.log("STATUS DEBITOS:", debitosRes.status);
        console.log("CONTENT TYPE DEBITOS:", debitosRes.headers['content-type']);

        // =====================================================
        // CREAR PDF FINAL
        // =====================================================

        const pdfFinal = await PDFDocument.create();

        // =====================================================
        // CARGAR PDF DE LA NOTA
        // =====================================================

        const pdfNota = await PDFDocument.load(
            notaRes.data
        );

        // =====================================================
        // CARGAR PDF DE DÉBITOS
        // =====================================================

        const pdfDebitos = await PDFDocument.load(
            debitosRes.data
        );

        // =====================================================
        // AGREGAR PÁGINAS DE LA NOTA
        // =====================================================

        const pagesNota = await pdfFinal.copyPages(
            pdfNota,
            pdfNota.getPageIndices()
        );

        pagesNota.forEach(page => {
            pdfFinal.addPage(page);
        });

        // =====================================================
        // AGREGAR PÁGINAS DEL REPORTE DE DÉBITOS
        // =====================================================

        const pagesDebitos = await pdfFinal.copyPages(
            pdfDebitos,
            pdfDebitos.getPageIndices()
        );

        pagesDebitos.forEach(page => {
            pdfFinal.addPage(page);
        });

        // =====================================================
        // GENERAR PDF FINAL
        // =====================================================

        const pdfBytes = await pdfFinal.save();

        // =====================================================
        // ENVIAR PDF AL CLIENTE
        // =====================================================

        res.setHeader(
            "Content-Type",
            "application/pdf"
        );

        res.setHeader(
            "Content-Disposition",
            "inline; filename=BNA_Completo.pdf"
        );

        return res.send(
            Buffer.from(pdfBytes)
        );

    } catch (error) {

        console.error(
            "========================================"
        );

        console.error(
            "ERROR GENERANDO REPORTE BANCO NACION"
        );

        console.error(
            "========================================"
        );

        console.error(
            "STATUS JASPER:",
            error.response?.status
        );

        console.error(
            "STATUS TEXT:",
            error.response?.statusText
        );

        console.error(
            "URL:",
            error.config?.url
        );

        console.error(
            "PARAMETROS:",
            error.config?.params
        );

        if (error.response?.data) {

            try {

                const mensaje = Buffer
                    .from(error.response.data)
                    .toString("utf-8");

                console.error(
                    "RESPUESTA JASPER:"
                );

                console.error(mensaje);

            } catch (e) {

                console.error(
                    "No se pudo interpretar la respuesta de Jasper"
                );

            }

        } else {

            console.error(
                "ERROR:",
                error.message
            );

        }

        console.error(
            "========================================"
        );

        return res.status(500).json({
            error: "No se pudieron generar los reportes",
            detalle: error.response?.status || error.message
        });
    }
};

async function ReporteOrganismo (req, res,cod_deb, fecha) {
  
  console.log("reporte ORGANISMOS");
  console.log("cod_deb:", cod_deb);
  console.log("fecha:", fecha);
    try {
        const response = await axios.get(
          'http://54.94.40.190/jasperserver/rest_v2/reports/Reports/Debitos/Envios/ORGANISMOS/NotaEnvioOrganismos.pdf',
          {
              auth: {
                  username: 'jasperadmin',
                  password: 'WNIVpb1Cgcx=',
              },
              responseType: 'arraybuffer',
              params: {
                  codigodebito: cod_deb,
                  fecha: fecha  
              }
          }
      );

        // 👇 Headers CLAVE
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Disposition", "inline; filename=reporte.pdf");
        res.setHeader("Content-Length", response.data.length);

        return res.send(response.data);

    } catch (error) {
    const data = error.response?.data;

    if (data) {
        const mensaje = Buffer.from(data).toString("utf-8");
        console.error("ERROR JASPER:", mensaje);
    }

    return res.status(500).json({
        error: "No se pudo generar el reporte"
    });
}
  }




const GenerarNotas = (req, res) => {
  const cod_deb = req.query.cod_deb;
  const fecha = req.query.fecha;
  console.log("GenerarNotas - cod_deb:", cod_deb);
  console.log("GenerarNotas - fecha:", fecha);

  if (['34','37'].includes(cod_deb)) {

    console.log("notas banco santiago");
    return ReporteBancoSantiago(req, res,cod_deb, fecha );

  } else if (['11'].includes(cod_deb)) {

    console.log("nota banco nacion");
    return ReporteBancoNacion(req, res,cod_deb, fecha );

  }else{
    console.log("notas organismos");
    return ReporteOrganismo(req, res,cod_deb, fecha);
  }
  

  
}


const GenerarEnvios = (req, res ) => {
  
  const cod_deb = req.query.cod_deb;
  const fecha = req.query.fecha;
  console.log("GenerarEnvios - cod_deb:", cod_deb);
  console.log("GenerarEnvios - fecha:", fecha);

  if (['34','37'].includes(cod_deb)) {

    console.log("TXT BSE");
    return generartxt(req, res,cod_deb, fecha );

  } else if (['11'].includes(cod_deb)) {

    console.log("TXT BANCO NACION");
    return generartxt(req, res,cod_deb, fecha );

  }else if (['17'].includes(cod_deb)) {

    console.log("DBF PODER JUDICIAL");
    return generarDbf(req, res,cod_deb, fecha );

  }
  else{
    console.log("EXCEL ORGANISMOS");
    //return ReporteOrganismo(req, res,cod_deb, fecha);
    
    if(cod_deb=='25'){
                generartxt(req, res,cod_deb, fecha );
            }
    return generarExcelFormateado(req,res,cod_deb,fecha);        
  }
  

  
}


  const gastoAdministrativo = (datos) => {
    console.log("COD_DEB:", datos[0].COD_DEB);
    console.log("Tipo:", typeof datos[0].COD_DEB);

  if (!datos.length) return [];
  
  const codDeb = Number(datos[0].COD_DEB);

  const datosConGastos = datos.map(x => {
      const monto = Number(x.MTO_CUO) || 0;
      let adicional = 0;

      if ([11, 48].includes(codDeb)) adicional = 500;

      else if ([34, 37].includes(codDeb)) adicional = 1;

      else if ([51].includes(codDeb)) adicional = monto * 0.064395955;
        const montoFinal = monto + adicional;

   // console.log(
     return {
        ...x,
        MTO_CUO: montoFinal,
      };
    });
    const montoConGastos = datosConGastos.reduce(
        (acc, x) => acc + x.MTO_CUO,
        0
    );

    console.log("COD_DEB:", codDeb);
    console.log("MontoTotal con gastos administrativos:", montoConGastos);

    return {datosConGastos,montoConGastos};
};


export {
    paginainicio,    
    debitosindex,
    gastoAdministrativo,
    consultarDebitos,
    grabardatos,
    cierreEjercicio,
   // seleccionarGrabados,

    generarDebitos,
    generartxt,
    generarDbf,
    GenerarNotas,
    GenerarEnvios,
    generarExcel,
    generarExcelFormateado,
    
    reportePDFBasico,
    ReporteOrganismo,
    ReporteBancoSantiago,
    ReporteBancoNacion,

    guardarCuil,
    agruparPorNroAgente

}
