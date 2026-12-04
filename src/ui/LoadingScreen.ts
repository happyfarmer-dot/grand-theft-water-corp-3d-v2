const LOADING_TIPS = [
  '💡 提示：在手機上，左手碰左半螢幕任意位置即可生成浮動搖桿，右手拖曳可 360° 旋轉視角！',
  '🚗 提示：上車後自動切換正宗 GTA 手機方向鍵＋油門／煞車／手煞甩尾，也可於設定切換搖桿轉向。',
  '🔧 提示：把撞到冒黑煙的車直接開進西側「阿明水電噴漆廠」光圈，就能免費瞬間翻新修好！',
  '🚀 提示：開著局長跑車或台灣小黃衝上廣場黃色跳台，挑戰高空特技飛車獎金！',
  '💥 提示：開著高壓清洗水車直接撞破一樓營業大廳落地玻璃門，感受 Rapier3D 物理碎裂！',
  '🚨 提示：坐進政風警用巡邏車按下喇叭鍵（H / 📢），即可開啟紅藍爆閃警燈與警笛！',
];

export class LoadingScreen {
  private root: HTMLElement;
  private barFill: HTMLElement;
  private statusEl: HTMLElement;
  private tipEl: HTMLElement;
  private startBtn: HTMLButtonElement;
  private slides: HTMLElement[];
  private slideIdx = 0;
  private tipIdx = 0;
  private slideTimer: number | null = null;

  constructor() {
    this.root = document.getElementById('loading-screen')!;
    this.barFill = document.getElementById('loading-bar-fill')!;
    this.statusEl = document.getElementById('loading-status')!;
    this.tipEl = document.getElementById('loading-tip')!;
    this.startBtn = document.getElementById('btn-start-game') as HTMLButtonElement;
    this.slides = Array.from(document.querySelectorAll('.loading-bg-slide'));

    this.tipEl.textContent = LOADING_TIPS[0];
    this.slideTimer = window.setInterval(() => {
      this.slideIdx = (this.slideIdx + 1) % this.slides.length;
      this.slides.forEach((el, i) => {
        el.classList.toggle('active', i === this.slideIdx);
      });
      this.tipIdx = (this.tipIdx + 1) % LOADING_TIPS.length;
      this.tipEl.textContent = LOADING_TIPS[this.tipIdx];
    }, 3600);
  }

  public setProgress(ratio: number, statusText: string): void {
    const pct = Math.min(100, Math.max(0, Math.round(ratio * 100)));
    this.barFill.style.width = `${pct}%`;
    this.statusEl.textContent = `${statusText} (${pct}%)`;
  }

  public waitForUserStart(): Promise<void> {
    this.setProgress(1, '資源就緒！準備進入罪惡營業處 v2.0');
    this.startBtn.classList.add('ready');

    return new Promise((resolve) => {
      let started = false;
      const finish = () => {
        if (started) return;
        started = true;
        window.removeEventListener('keydown', onKey);
        if (this.slideTimer !== null) {
          clearInterval(this.slideTimer);
          this.slideTimer = null;
        }
        this.root.classList.add('hidden');
        setTimeout(() => {
          this.root.style.display = 'none';
        }, 480);
        resolve();
      };

      const onKey = (e: KeyboardEvent) => {
        if (e.code === 'Space' || e.code === 'Enter') finish();
      };

      this.startBtn.addEventListener('click', finish, { once: true });
      window.addEventListener('keydown', onKey);
    });
  }
}
