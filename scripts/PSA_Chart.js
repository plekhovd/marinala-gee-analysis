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
var endDate   = '2027-01-01';

var vegetationThreshold = 0.75;   // NDVI-based vegetation mask
var statsScale = 20;             // update for performance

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
// --- Red-Edge NDVI ---
function addRedEdgeNDVI(img) {
  return img.addBands(
    img.normalizedDifference(['B8A', 'B5']).rename('INDEX')
  );
}

var indexed = s2.map(addRedEdgeNDVI);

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

// ------------------------------------------------------
// 8. DEFINE SAMPLE POINTS
// ------------------------------------------------------

var pointLocations = ee.FeatureCollection([
  ee.Feature(
    ee.Geometry.Point([-91.129600, 14.063911]),
    {point_id: 1}
  ),
  ee.Feature(
    ee.Geometry.Point([-91.122234, 14.068062]),
    {point_id: 2}
  ),
  ee.Feature(
    ee.Geometry.Point([-91.131770, 14.068062]),
    {point_id: 3}
  ),
  ee.Feature(
    ee.Geometry.Point([-91.126664, 14.066420]),
    {point_id: 4}
  ),
  ee.Feature(
    ee.Geometry.Point([-91.124693, 14.067469]),
    {point_id: 5}
  ),
  ee.Feature(
    ee.Geometry.Point([-91.119323, 14.044955]),
    {point_id: 6}
  ),
  ee.Feature(
    ee.Geometry.Point([-91.123227, 14.047517]),
    {point_id: 7}
  )
]);

print('Number of sample points:', pointLocations.size());
Map.addLayer(pointLocations, {color: 'yellow'}, 'Sample Points');

// ------------------------------------------------------
// 9. EXTRACT QUARTERLY POINT VALUES AND PLANTATION MEAN
// ------------------------------------------------------

var chartPoints = pointLocations.map(function(feature) {
  return feature.set(
    'series',
    ee.String('PSA ').cat(
      ee.Number(feature.get('point_id')).format()
    )
  );
});

// Add the entire plantation as another region
var plantationFeature = ee.Feature(userGeometry, {
  series: 'Plantation Mean'
});

// Combine points and plantation boundary
var chartRegions = chartPoints.merge(
  ee.FeatureCollection([plantationFeature])
);

print('Chart regions:', chartRegions);

// ======================================================
// 10. GENERATE INDIVIDUAL POINT TIME-SERIES CHARTS
// ======================================================

// Create one chart for each sample point
var pointIds = ee.List.sequence(1, 7);

pointIds.evaluate(function(ids) {

  ids.forEach(function(pointId) {

    // Select the current point
    var selectedPoint = chartPoints.filter(
      ee.Filter.eq('point_id', pointId)
    );

    // Combine the selected point with the plantation boundary
    var regions = selectedPoint.merge(
      ee.FeatureCollection([plantationFeature])
    );

    // Generate chart
    var chart = ui.Chart.image.seriesByRegion({
      imageCollection: quarterly,
      regions: regions,
      reducer: ee.Reducer.mean(),
      band: 'INDEX',
      scale: 10,
      xProperty: 'system:time_start',
      seriesProperty: 'series'
    })
    .setChartType('LineChart')
    .setOptions({

      title: 'NDRE Time Series - PSA ' + pointId,

      hAxis: {
        title: 'Date',
        format: 'YYYY-MM',
        slantedText: true,
        slantedTextAngle: 45
      },

      vAxis: {
        title: 'NDRE'
      },

      series: {
        0: {
          color: '#2166ac',
          lineWidth: 2,
          pointSize: 3
        },
        1: {
          color: '#000000',
          lineWidth: 4,
          pointSize: 0
        }
      },

      interpolateNulls: false,
      legend: {
        position: 'bottom'
      }

    });

    print(chart);

  });

});
