import * as charts from 'echarts';
import { exportDataPages } from './StoryChart/StoryChartExportDataPages';


export function echarts(node: HTMLElement, params: { option: charts.EChartsOption; index: number; dataDefined: boolean }) {
	const chart: charts.ECharts = charts.init(node);
	chart.setOption(params.option);
	if (params.dataDefined) {
		exportDataPages.update(dataPages => {
			let page = dataPages.pages.find(p => p.index === params.index);
			if (!page) {
				page = { index: params.index, image: echartsGetImage(chart) };
				dataPages.pages.push(page);
			}
			else {
				page.image = echartsGetImage(chart);
			}
			return dataPages;
		});
	}
	return followContainerSize(node, chart);
};


export function echartsLoading(node: HTMLElement, option: any) {
	const chart: charts.ECharts = charts.init(node);
	chart.showLoading();
	chart.setOption(option);
	return followContainerSize(node, chart);
};


// Charts are drawn at their container's size when created; the story panel can be resized afterwards
// (or be hidden until a project area exists), so redraw on every size change.
function followContainerSize(node: HTMLElement, chart: charts.ECharts) {
	const observer = new ResizeObserver(() => {
		if (!chart.isDisposed()) chart.resize();
	});
	observer.observe(node);
	return {
		destroy(): void {
			observer.disconnect();
			chart.dispose();
		}
	};
}


function echartsGetImage(chart: charts.ECharts): string {
	// const chart: charts.ECharts = charts.init();
	const chartImage: string = chart.getDataURL({
		type: 'png',
		pixelRatio: 2,
		backgroundColor: '#fff',
	});

	return chartImage;
};
