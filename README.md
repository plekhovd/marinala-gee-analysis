# Marinalá Google Earth Engine Analysis

Google Earth Engine (GEE) scripts for Sentinel-2 remote sensing analysis of the Marinalá archaeological site, Escuintla, Guatemala.

## Overview

This repository contains three JavaScript scripts developed in Google Earth Engine for analyzing vegetation patterns and temporal changes within the Marinalá study area. The workflows use Sentinel-2 Surface Reflectance Harmonized imagery to generate quarterly vegetation-index composites, identify vegetation anomalies, and examine temporal variation at selected sample locations.

## Data

The analysis uses the following dataset:

- **Sentinel-2 Level-2A Surface Reflectance Harmonized:** `COPERNICUS/S2_SR_HARMONIZED`
- **Cloud filtering:** Images with a `CLOUDY_PIXEL_PERCENTAGE` greater than or equal to 20% are excluded.
- **Cloud masking:** The Scene Classification Layer (SCL) is used to mask cloud shadows, clouds, cirrus, and snow/ice (classes 3, 8, 9, 10, and 11).

The default analysis period begins on 1 January 2018. End dates are configurable within each script.

## Scripts

### 1. `PSA_Analysis.js`

Generates quarterly vegetation-index composites and a spatial persistence raster identifying recurring vegetation anomalies.

Available vegetation indices:
- **NDVI:** Normalized Difference Vegetation Index (B8, B4).
- **NDMI:** Normalized Difference Moisture Index (B8A, B11).
- **NDRE:** Red-Edge Normalized Difference Vegetation Index (B8A, B5).

The user must uncomment one vegetation-index option before running the script.

The workflow:
1. Loads and filters Sentinel-2 imagery.
2. Applies SCL-based cloud masking.
3. Calculates the selected vegetation index.
4. Generates an overall median NDVI composite and applies a vegetation threshold of 0.75 to create a vegetation mask.
5. Generates quarterly median composites of the selected vegetation index.
6. Calculates the mean and standard deviation for each quarterly composite.
7. Identifies pixels deviating from the quarterly mean by at least the specified standard deviation threshold.
8. Sums anomalous quarters to generate a spatial persistence raster.

The default anomaly threshold is ±1 standard deviation. Both positive and negative deviations are included.

### 2. `PSA_Analysis_PlusMinus.js`

Generates a directional vegetation-anomaly persistence raster using the same general processing workflow.

Available vegetation indices:
- **NDVI:** B8, B4.
- **NDMI:** B8A, B11.
- **NDRE:** B8A, B5.

The user must uncomment one vegetation-index option before running the script.

An additional parameter allows the user to select the direction of anomalies:

- `above`: Identifies values at least the specified number of standard deviations above the quarterly mean.
- `below`: Identifies values at least the specified number of standard deviations below the quarterly mean.

The default direction is `below`, with a threshold of 1 standard deviation.

The output represents the number of quarters in which the selected directional anomaly occurs.

### 3. `PSA_Chart.js`

Generates quarterly NDRE time-series charts for seven predefined sample locations within the study area.

The workflow:
1. Loads and filters Sentinel-2 imagery.
2. Applies SCL-based cloud masking.
3. Calculates NDRE (B8A, B5).
4. Generates an overall median NDVI composite and applies the vegetation threshold to create a vegetation mask.
5. Generates quarterly median NDRE composites.
6. Extracts quarterly NDRE values at seven predefined sample points.
7. Calculates the mean NDRE across the plantation boundary.
8. Generates individual time-series charts comparing each sample point with the plantation-wide mean.

The script produces seven charts, one for each sample point.

## Processing parameters

The following parameters can be modified within the scripts:

| Parameter | Default | Description |
|---|---|---|
| `startDate` | 2018-01-01 | Start of the analysis period |
| `endDate` | Script-dependent | End of the analysis period (exclusive in Earth Engine) |
| `vegetationThreshold` | 0.75 | NDVI threshold used to create the vegetation mask |
| `sigmaThreshold` | 1.0 | Standard deviation threshold for anomaly identification |
| `statsScale` | 20 | Spatial resolution used for regional statistics |
| `anomalyDirection` | below | Direction of anomalies in `PSA_Analysis_PlusMinus.js` |

The study-area geometry and sample-point locations are defined directly within the scripts and can be modified as required.

## Running the scripts

1. Open the [Google Earth Engine Code Editor](https://code.earthengine.google.com/).
2. Copy the contents of the desired JavaScript file into the Code Editor.
3. Review and modify the input parameters as necessary.
4. For `PSA_Analysis.js` and `PSA_Analysis_PlusMinus.js`, uncomment exactly one vegetation-index option.
5. For `PSA_Analysis_PlusMinus.js`, select the desired anomaly direction.
6. Run the script.

The persistence scripts generate raster outputs that can be exported to Google Drive as GeoTIFF files. The chart script generates time-series charts within the Earth Engine interface.

## Repository structure

```text
marinala-gee-analysis/
├── README.md
├── LICENSE
└── scripts/
    ├── PSA_Analysis.js
    ├── PSA_Analysis_PlusMinus.js
    └── PSA_Chart.js
```

## License

This repository is made available under the MIT License. See `LICENSE` for details.

## Citation

A permanent DOI and citation information will be added following archival of a repository release through Zenodo.
