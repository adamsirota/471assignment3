# What Makes a Country Happy?

An interactive visualization of the World Happiness Report 2026. A scatter plot
of happiness rank against six explanatory factors is linked to a per-country
breakdown chart, with a year slider (2019 to 2025) and color showing which
countries are happier or less happy than the factors predict.

**Live demo:** https://adamsirota.github.io/471assignment3/

**Team:** Alex Zheng and Adam Sirota (CMSC471, Fall 2026, Group #3)

## Running locally

The page loads its data with `d3.csv`, which doesn't work when `index.html` is opened directly (`file://`), so it needs a local server:

1. Open the project folder in VS Code.
2. Install the **Live Server** extension if you don't have it.
3. Right-click `index.html` and choose **Open with Live Server**.

## Data

World Happiness Report 2026, Figure 2.1 data (https://worldhappiness.report/ed/2026/),
in `data/WHR26_Data_Figure_2.1.csv`. Helliwell, J. F., Layard, R., Sachs, J. D.,
De Neve, J.-E., Aknin, L. B., & Wang, S. (Eds.). (2026). World Happiness Report 2026.
University of Oxford: Wellbeing Research Centre.
