const margin = { top: 28, right: 24, bottom: 56, left: 64 };
const width = 820 - margin.left - margin.right;
const height = 520 - margin.top - margin.bottom;

const socialFormat = d3.format(".3f");
const rFormat = d3.format(".2f");

const svg = d3.select("#vis")
    .append("svg")
    .attr("viewBox", `0 0 ${width + margin.left + margin.right} ${height + margin.top + margin.bottom}`)
    .attr("role", "img")
    .attr("aria-label", "Scatter plot of happiness rank versus social support");

const chart = svg.append("g")
    .attr("transform", `translate(${margin.left},${margin.top})`);

chart.append("defs")
    .append("clipPath")
    .attr("id", "plot-clip")
    .append("rect")
    .attr("width", width)
    .attr("height", height);

const grid = chart.append("g").attr("class", "grid");

const xAxisG = chart.append("g")
    .attr("class", "x-axis")
    .attr("transform", `translate(0,${height})`);

const yAxisG = chart.append("g")
    .attr("class", "y-axis");

chart.append("text")
    .attr("class", "axis-label")
    .attr("x", width / 2)
    .attr("y", height + 42)
    .attr("text-anchor", "middle")
    .text("Social support (ladder points explained)");

chart.append("text")
    .attr("class", "axis-label")
    .attr("transform", "rotate(-90)")
    .attr("x", -height / 2)
    .attr("y", -46)
    .attr("text-anchor", "middle")
    .text("Happiness rank (1 = happiest)");

const plot = chart.append("g").attr("clip-path", "url(#plot-clip)");
const trend = plot.append("line").attr("class", "trend");
const dots = plot.append("g");
const highlight = plot.append("circle")
    .attr("class", "highlight")
    .attr("r", 8)
    .style("display", "none");

const rLabel = chart.append("text")
    .attr("class", "r-label")
    .attr("x", 12)
    .attr("y", 18);

const overlay = chart.append("rect")
    .attr("width", width)
    .attr("height", height)
    .attr("fill", "none")
    .attr("pointer-events", "all");

const tooltip = d3.select("#tooltip");
const summary = d3.select("#summary");
const yearSelect = d3.select("#year");

const xScale = d3.scaleLinear().range([0, width]);
const yScale = d3.scaleLinear().range([0, height]);

let byYear = new Map();
let current = [];
let delaunay = null;

function fit(data) {
    const xMean = d3.mean(data, d => d.social);
    const yMean = d3.mean(data, d => d.rank);
    let sxx = 0;
    let syy = 0;
    let sxy = 0;
    for (const d of data) {
        const dx = d.social - xMean;
        const dy = d.rank - yMean;
        sxx += dx * dx;
        syy += dy * dy;
        sxy += dx * dy;
    }
    return {
        slope: sxy / sxx,
        intercept: yMean - (sxy / sxx) * xMean,
        r: sxy / Math.sqrt(sxx * syy),
        n: data.length
    };
}

function signed(value) {
    const text = rFormat(Math.abs(value));
    return value < 0 ? `−${text}` : text;
}

function render(year) {
    current = (byYear.get(year) || []).slice().sort((a, b) => a.rank - b.rank);
    highlight.style("display", "none");
    tooltip.style("display", "none");

    xScale.domain([0, d3.max(current, d => d.social) * 1.06]);
    yScale.domain([1, d3.max(current, d => d.rank)]);

    xAxisG.transition().duration(400).call(d3.axisBottom(xScale).ticks(6));
    yAxisG.transition().duration(400).call(d3.axisLeft(yScale).ticks(8).tickFormat(d3.format("d")));

    grid.selectAll("line")
        .data(yScale.ticks(8))
        .join("line")
        .attr("x1", 0)
        .attr("x2", width)
        .attr("y1", d => yScale(d))
        .attr("y2", d => yScale(d));

    const model = fit(current);
    const [x0, x1] = xScale.domain();
    trend.transition().duration(400)
        .attr("x1", xScale(x0))
        .attr("y1", yScale(model.intercept + model.slope * x0))
        .attr("x2", xScale(x1))
        .attr("y2", yScale(model.intercept + model.slope * x1));

    dots.selectAll("circle")
        .data(current, d => d.country)
        .join(
            enter => enter.append("circle")
                .attr("class", "dot")
                .attr("r", 0)
                .attr("cx", d => xScale(d.social))
                .attr("cy", d => yScale(d.rank))
                .call(enter => enter.transition().duration(400).attr("r", 5)),
            update => update.call(update => update.transition().duration(400)
                .attr("cx", d => xScale(d.social))
                .attr("cy", d => yScale(d.rank))
                .attr("r", 5)),
            exit => exit.call(exit => exit.transition().duration(300).attr("r", 0).remove())
        );

    delaunay = d3.Delaunay.from(
        current,
        d => xScale(d.social),
        d => yScale(d.rank)
    );

    const rText = signed(model.r);
    const direction = model.r < 0
        ? "Countries with more social support tend to have a better (lower) happiness rank."
        : "Countries with more social support tend to have a worse (higher) happiness rank.";

    rLabel.text(`Pearson r = ${rText}`);
    summary.text(`${year}: ${model.n} countries. Pearson r = ${rText}. ${direction}`);
    svg.attr("aria-label",
        `Scatter plot of happiness rank versus social support in ${year}. Pearson correlation ${rText}. ${direction}`);
}

overlay
    .on("mousemove", (event) => {
        if (!delaunay || current.length === 0) return;
        const [mx, my] = d3.pointer(event);
        const d = current[delaunay.find(mx, my)];
        highlight
            .style("display", null)
            .attr("cx", xScale(d.social))
            .attr("cy", yScale(d.rank));
        tooltip
            .style("display", "block")
            .style("left", `${event.pageX + 12}px`)
            .style("top", `${event.pageY + 12}px`)
            .html(
                `<strong>${d.country}</strong><br>` +
                `Rank ${d.rank}<br>` +
                `Social support ${socialFormat(d.social)}`
            );
    })
    .on("mouseleave", () => {
        highlight.style("display", "none");
        tooltip.style("display", "none");
    });

d3.csv("data/WHR26_Data_Figure_2.1.csv", (row) => {
    const social = row["Explained by: Social support"];
    if (social === undefined || social === "") return null;
    return {
        year: +row.Year,
        rank: +row.Rank,
        country: row["Country name"],
        social: +social
    };
}).then((rows) => {
    const data = rows.filter((d) =>
        d && Number.isFinite(d.year) && Number.isFinite(d.rank) && Number.isFinite(d.social)
    );
    byYear = d3.group(data, (d) => d.year);
    const years = Array.from(byYear.keys()).sort((a, b) => b - a);

    yearSelect.selectAll("option")
        .data(years)
        .join("option")
        .attr("value", (d) => d)
        .text((d) => d);

    yearSelect.on("change", () => render(+yearSelect.property("value")));
    render(years[0]);
}).catch((error) => {
    summary.text("Could not load the World Happiness Report file.");
    console.error(error);
});
