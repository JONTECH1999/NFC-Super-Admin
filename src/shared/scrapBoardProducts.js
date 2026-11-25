export const PRICE_LIST_IMAGE = "/scrap-board-pricelist.jpg";

export const scrapBoardPhotos = {
  circuit: "https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1000&q=85",
  boards: "https://images.unsplash.com/photo-1591405351990-4726e331f141?auto=format&fit=crop&w=1000&q=85",
  components: "https://images.unsplash.com/photo-1555617981-dac3880eac6e?auto=format&fit=crop&w=1000&q=85",
};

export const shopBannerImages = [
  { src: PRICE_LIST_IMAGE, alt: "Scrap Board price list for coded and non-code boards" },
  { src: scrapBoardPhotos.circuit, alt: "Scrap circuit board" },
  { src: scrapBoardPhotos.boards, alt: "Scrap electronic boards" },
  { src: scrapBoardPhotos.components, alt: "Scrap board electronic components" },
  { src: `${scrapBoardPhotos.circuit}&h=1200`, alt: "Close-up of a scrap circuit board" },
];

export const scrapBoardProducts = [
  { id: "coded-a1", name: "Coded Board A1", category: "Coded board", walkIn: 80, pickup: 60, image: scrapBoardPhotos.circuit, gallery: [scrapBoardPhotos.circuit, scrapBoardPhotos.boards, PRICE_LIST_IMAGE], description: "We buy A1 coded scrap boards. Bring the board for inspection and we will confirm its grade and final offer." },
  { id: "coded-a2", name: "Coded Board A2", category: "Coded board", walkIn: 250, pickup: 230, image: scrapBoardPhotos.boards, gallery: [scrapBoardPhotos.boards, scrapBoardPhotos.components, PRICE_LIST_IMAGE], description: "We buy A2 coded scrap boards. Final classification and offer are confirmed after inspection." },
  { id: "coded-a3", name: "Coded Board A3", category: "Coded board", walkIn: 740, pickup: 720, image: scrapBoardPhotos.components, gallery: [scrapBoardPhotos.components, scrapBoardPhotos.circuit, PRICE_LIST_IMAGE], description: "We buy A3 coded scrap boards. Contact us or visit with your board so we can verify its grade." },
  { id: "coded-a4", name: "Coded Board A4", category: "Coded board", walkIn: 1020, pickup: 1000, image: scrapBoardPhotos.circuit, gallery: [scrapBoardPhotos.circuit, scrapBoardPhotos.components, PRICE_LIST_IMAGE], description: "We buy A4 coded scrap boards. The listed amount is a guide; the final offer follows inspection." },
  { id: "coded-a5", name: "Coded Board A5", category: "Coded board", walkIn: 1300, pickup: 1280, image: scrapBoardPhotos.boards, gallery: [scrapBoardPhotos.boards, scrapBoardPhotos.circuit, PRICE_LIST_IMAGE], description: "We buy A5 coded scrap boards. Get in touch before pickup to confirm details and availability." },
  { id: "non-code-16", name: "Non-code Board · 16", category: "Non-code board", walkIn: 50, pickup: 40, image: scrapBoardPhotos.components, gallery: [scrapBoardPhotos.components, scrapBoardPhotos.boards, PRICE_LIST_IMAGE], description: "We buy non-code scrap boards in the 16 category shown on our price list. Bring the item for inspection and confirmation." },
  { id: "non-code-32", name: "Non-code Board · 32", category: "Non-code board", walkIn: 200, pickup: 180, image: scrapBoardPhotos.circuit, gallery: [scrapBoardPhotos.circuit, scrapBoardPhotos.boards, PRICE_LIST_IMAGE], description: "We buy non-code scrap boards in the 32 category shown on our price list. Final grading is confirmed in person." },
  { id: "non-code-64", name: "Non-code Board · 64", category: "Non-code board", walkIn: 450, pickup: 430, image: scrapBoardPhotos.boards, gallery: [scrapBoardPhotos.boards, scrapBoardPhotos.components, PRICE_LIST_IMAGE], description: "We buy non-code scrap boards in the 64 category shown on our price list. Send an inquiry to arrange a visit or pickup." },
  { id: "non-code-128", name: "Non-code Board · 128", category: "Non-code board", walkIn: 640, pickup: 620, image: scrapBoardPhotos.components, gallery: [scrapBoardPhotos.components, scrapBoardPhotos.circuit, PRICE_LIST_IMAGE], description: "We buy non-code scrap boards in the 128 category shown on our price list. The board and final offer are subject to inspection." },
  { id: "non-code-256", name: "Non-code Board · 256", category: "Non-code board", walkIn: 880, pickup: 850, image: scrapBoardPhotos.boards, gallery: [scrapBoardPhotos.boards, scrapBoardPhotos.circuit, PRICE_LIST_IMAGE], description: "We buy non-code scrap boards in the 256 category shown on our price list. Message us to confirm the board type and pickup details." },
];
