// ======================================================
// 1. INPUTS
// ======================================================

var Marinala = ee.Geometry.Polygon([
  [
    [-91.11889603966586, 14.073034417162955],
    [-91.12438920372836, 14.073034417162955],
    [-91.13237145775668, 14.07261814371157],
    [-91.13245728844515, 14.043762986260765],
    [-91.11550572747103, 14.043762986260765],
    [-91.11552718514315, 14.0512151063164],
    [-91.12312320107333, 14.052172623711243],
    [-91.12308028572909, 14.053150952564911],
    [-91.12157824868075, 14.053234214401934],
    [-91.11889603966586, 14.073034417162955]
  ]
]);

var userGeometry = Marinala;
var startDate = '2018-01-01';
var endDate   = '2027-12-31';

var vegetationThreshold = 0.75;   // NDVI-based vegetation mask
var sigmaThreshold = 1.0;        // ±1 sigma
var statsScale = 20;             // update for performance
var anomalyDirection = 'below'; // Choose anomaly direction: 'above' or 'below'

Map.centerObject(userGeometry, 14);

// ======================================================
// 2. LOAD SENTINEL-2 SR HARMONIZED
// ======================================================

var s2 = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
  .filterBounds(userGeometry)
  .filterDate(startDate, endDate)
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 20));

print('Raw image count:', s2.size());

// ======================================================
// 3. CLOUD MASKING (SCL)
// ======================================================

function maskClouds(image) {
  var scl = image.select('SCL');
  var mask = scl
    .neq(3)   // shadow
    .and(scl.neq(8))
    .and(scl.neq(9))
    .and(scl.neq(10))
    .and(scl.neq(11));

  return image.updateMask(mask);
}

s2 = s2.map(maskClouds);

// ======================================================
// 4. INDEX FUNCTIONS
// ======================================================
// --- NDVI ---
function addNDVI(img) {
  return img.addBands(
    img.normalizedDifference(['B8', 'B4']).rename('INDEX')
  );
}

// --- NDMI ---
function addNDMI(img) {
  return img.addBands(
    img.normalizedDifference(['B8A', 'B11']).rename('INDEX')
  );
}

// --- Red-Edge NDVI ---
function addRedEdgeNDVI(img) {
  return img.addBands(
    img.normalizedDifference(['B8A', 'B5']).rename('INDEX')
  );
}

// ======================================================
// 5. BUILD INDEX COLLECTION (CHOOSE ONE FOR PERFORMANCE)
// ======================================================

// Uncomment ONE of these:
//var indexed = s2.map(addNDVI);
//var indexed = s2.map(addNDMI);
//var indexed = s2.map(addRedEdgeNDVI);

print('Indexed sample:', indexed.first());

// ======================================================
// 6. OVERALL MEDIAN NDVI → VEGETATION MASK
// ======================================================

var ndviForMask = s2.map(function(img) {
  return img.normalizedDifference(['B8', 'B4']).rename('NDVI');
});

var overallNDVI = ndviForMask
  .median()
  .clip(userGeometry);

var vegetationMask = overallNDVI
  .gt(vegetationThreshold)
  .selfMask();

// Map.addLayer(overallNDVI, {min:0, max:0.8, palette:['brown','yellow','green']}, 'Overall NDVI');
print('Vegetation mask:', vegetationMask);

// ======================================================
// 7. BUILD QUARTERLY COMPOSITES
// ======================================================

var start = ee.Date(startDate);
var end = ee.Date(endDate);

var quarterCount = end.difference(start, 'month')
  .divide(3)
  .ceil();

var quarters = ee.List.sequence(0, quarterCount.subtract(1));

var quarterly = ee.ImageCollection(
  quarters.map(function(q) {
    var start = ee.Date(startDate).advance(ee.Number(q).multiply(3), 'month');
    var end   = start.advance(3, 'month');

    var imgs = indexed
      .filterDate(start, end)
      .select('INDEX');

    return ee.Algorithms.If(
      imgs.size().gt(0),
      imgs
        .median()
        .clip(userGeometry)
        .updateMask(vegetationMask)
        .set('system:time_start', start.millis()),
      null
    );
  })
).filter(ee.Filter.notNull(['system:time_start']));

print('Quarterly composites:', quarterly.size());

// ======================================================
// 8. SIGMA ANOMALY + NULL-SAFE PERSISTENCE
// ======================================================

function sigmaPersistence(collection) {

  // Calculate mean and standard deviation for each quarter
  var withStats = collection.map(function(img) {

    var stats = img.reduceRegion({
      reducer: ee.Reducer.mean().combine({
        reducer2: ee.Reducer.stdDev(),
        sharedInputs: true
      }),
      geometry: userGeometry,
      scale: statsScale,
      maxPixels: 1e8,
      tileScale: 1
    });

    var mean = ee.Number(stats.get('INDEX_mean'));
    var std = ee.Number(stats.get('INDEX_stdDev'));

    return img.set({
      mean: mean,
      stdDev: std
    });
  });

  // Identify anomalies in the selected direction
  var flags = withStats.map(function(img) {

    var mean = ee.Number(img.get('mean'));
    var std = ee.Number(img.get('stdDev'));

    var valid = std.gt(0);

    var threshold = std.multiply(sigmaThreshold);

    var anomaly;

    if (anomalyDirection === 'above') {
      anomaly = img.subtract(mean).gte(threshold);
    } else {
      anomaly = img.subtract(mean).lte(threshold.multiply(-1));
    }

    return anomaly
      .updateMask(valid)
      .rename('anomaly');
  });

  // Sum anomalous quarters
  return flags.sum()
    .toInt16()
    .clip(userGeometry)
    .rename('sigma_persistence');
}

var persistence = sigmaPersistence(quarterly);

print('Final persistence raster:', persistence);

// ======================================================
// 9. VISUALIZATION
// ======================================================

Map.addLayer(
  persistence,
  {
    min: 0,
    max: 36,
    palette: ['black', 'blue', 'cyan', 'yellow', 'red']
  },
  '≥ ±1σ Persistence'
);

// ======================================================
// 10. EXPORT
// ======================================================

Export.image.toDrive({
  image: persistence.toFloat(),
  description: 'Quarterly_INDEX_1Sigma_DIRECTION_Persistence',
  folder: 'GEE_Exports',
  region: userGeometry,
  scale: 20,
  crs: 'EPSG:32615',
  maxPixels: 1e13
});
