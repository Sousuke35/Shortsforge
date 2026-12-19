# ShortsForge v0.7.1 — Kurulum ve kullanım

## Bilgisayarda çalıştırma

1. ZIP dosyasını çıkar.
2. Python 3 yüklü olduğundan emin ol.
3. Klasör içinde terminal aç ve `python3 server.py` komutunu çalıştır. Windows'ta `python server.py` de kullanılabilir.
4. Tarayıcıda `http://localhost:8000` adresini aç.
5. Hikâye türü, süre ve hikâye dilini (English / Türkçe) seç. `Generate story` ile sahneleri oluştur. Türkçe seçildiğinde yerleşik hikâye şablonları Türkçeye çevrilir ve ses önizlemesi Türkçe sesleri tercih eder. Review first modunda metinleri düzenle; Auto modunda hikâye oluşturulunca video render işlemi otomatik başlar.
6. Önizlemeyi oynat, gerekirse sahne ekle/sil ve `Generate video` ile videoyu dışa aktar.

## Ücretsiz Blender dışa aktarımı

1. Hikâyeni oluşturup sahneleri düzenle.
2. `Export Blender project` düğmesine bas. Telefonda Python dosyası indirilebilir; ancak Blender render işlemini çalıştırmak için Blender 3.6+ kurulu bir bilgisayar gerekir.
3. İndirilen `*-blender-render.py` dosyasını Blender 3.6+ ve FFmpeg kurulu bilgisayara aktar. `ffmpeg` komutunun PATH içinde olduğundan emin ol.
4. Terminalden `blender -b --python dosya-adi.py` komutunu çalıştır. Blender; saç, yüz, kıyafet detayları ve karaktere özel aksesuarları olan blok karakterler kurar. Orman, okul, oda, şehir, uzay ve spawn alanı gibi temalı sahneler oluşturur; kol/bacak eklemlerini ayrı pivotlarla hareket ettirir ve geniş, yakın, ikili çekimler arasında kamera hareketi uygular. Sahneyi PNG kareler olarak render eder; sistem FFmpeg kareleri H.264 MP4'e dönüştürür ve ayrıca `.blend` proje dosyası kaydedilir.
5. Bu, ücretsiz yerel, sinematik Blender render aktarımıdır; kendiliğinden bulut GPU sağlamaz. SheepIt ve Kaggle kullanımı manuel aktarım, hesap ve kota koşullarına tabidir. Sınırsız render garantisi yoktur.

## Ücretsiz Kaggle render aktarımı

1. Hikâyeni oluşturup sahneleri düzenle.
2. `Export Kaggle notebook` düğmesine bas. Cihazına hikâyeni ve Blender sahne betiğini içeren `.ipynb` dosyası iner.
3. Kaggle hesabında Notebooks bölümünden yeni notebook açıp `File > Import Notebook` ile bu dosyayı içe aktar. Kaggle'da Internet seçeneğini etkinleştir; GPU seçeneği hesabında/oturumunda sunuluyorsa açabilirsin.
4. Hücreleri sırayla çalıştır. İlk hücre Blender ve FFmpeg'i oturum ortamına kurar; sonraki hücre sahneyi oluşturup MP4 render eder.
5. İşlem tamamlandığında `shortsforge-render.mp4` dosyası `/kaggle/working` altında oluşur. Notebook Output/Files bölümünden indir.

**Önemli:** Bu aktarım Kaggle'a otomatik yükleme veya otomatik çalıştırma yapmaz. Notebook'u içe aktarma ve çalıştırma manuel adımlardır. Kaggle internet erişimi, ücretsiz oturum süresi, GPU uygunluğu ve kota sınırları değişebilir; kurulum/render başarısı garanti değildir. Ücretsiz ve sınırsız bulut GPU vaadi yoktur. Render süresi sahne sayısına ve oturum donanımına bağlıdır.

## Video ve yerel kütüphane

- Render edilen video cihazına indirilir. Tarayıcı depolama izni ve alanı yeterliyse My Videos bölümünde IndexedDB içine de kaydedilir; daha sonra yeniden indirilebilir veya listeden silinebilir.
- Tarayıcı depolama alanı sınırlıdır. Alan doluysa video indirme yine yapılır ancak tekrar indirilebilir kütüphane kopyası saklanamayabilir. Mobil cihazlarda bellek kullanımını sınırlamak için ses dosyası 25 MB ile sınırlıdır.
- Clear history, taslağı ve yerel video kütüphanesini temizler; cihazın İndirilenler klasörüne daha önce kaydedilmiş dosyaları silmez.

## MP4 dışa aktarma

MP4 dönüştürme için bilgisayarda FFmpeg kurulu olmalı ve `ffmpeg` komutu PATH içinde bulunmalı. FFmpeg yoksa video tarayıcının desteklediği WebM biçiminde indirilir. Statik hosting üzerinde yerel Python dönüştürücüsü bulunmadığından MP4 yerine WebM alınabilir.

## Seslendirme

- `Preview selected voice`, cihazında/tarayıcında bulunan İngilizce seslerden biriyle yalnızca önizleme yapar.
- Sesin videoya eklenmesi için telif hakkı kullanımına sahip olduğun MP3/WAV/OGG ses dosyasını `Add narration audio` bölümünden ekle.
- Tarayıcıların yerleşik konuşma seslerini doğrudan video kaydına almak güvenilir biçimde mümkün olmadığından TTS önizlemesi dışa aktarılan videoya otomatik eklenmez.
- Sahne geçişlerinde kısa, uygulama içinde üretilen sesler ve arka plan müziği kullanılır.

## İlk sürümün sınırları

- Hikâyeler gerçek bir LLM tarafından değil, uygulama içindeki düzenlenebilir İngilizce hikâye şablonlarıyla oluşturulur.
- Sahne motoru Three.js/WebGL ile CC0 lisanslı sekiz hazır bloklu GLB karakter kullanır: kahraman, şövalye, büyücü, korsan, astronot, robot, zombi ve prenses. Sahne temasına göre yalnızca gereken iki model indirilir.
- Karakterlerde idle, walk, run, jump, fall, wave, punch, cheer, dance ve death animasyonları bulunur. Hikâye bağlamına göre animasyon ve ikinci karakter tepkisi seçilir.
- Gövde kemiğine bağlı küçük kıyafet detayları, saç tutamları ve aksesuarlar eklenmiştir. Kamera sahneler arasında yakın, orta, ikili ve geniş çekimlere geçer.
- Karakterler Roblox'un resmî R15 avatarları değildir; Roblox-esintili özgün bloklu modellerdir.
- İlk kullanımda seçilen iki model GitHub/CDN üzerinden indirilir. Tarayıcı ve Three.js önbelleği sonraki kullanımlarda yeniden indirmeyi azaltır.
- Karakterler Roblox'un resmî modelleri veya Roblox Studio'dan içe aktarılmış rig'ler değildir; özgün Roblox-esintili 3D modellerdir.
- Three.js sabit sürümü jsDelivr üzerinden yüklendiği için 3D önizleme ve video render sırasında internet bağlantısı gerekir. Tarayıcıda WebGL desteği açık olmalıdır.
- Otomatik çok karakterli AI TTS, dudak senkronu, Roblox Studio rig'leri, YouTube'a otomatik yükleme ve kanal analizleri henüz yoktur.
- Proje ücretsiz ve yerel çalışacak şekilde tasarlanmıştır. Video ve taslaklar bu uygulamanın yerel tarayıcı depolamasında tutulur.

## Testler

Node.js ve Python kuruluysa proje klasöründe `npm test` komutunu çalıştır. Hikâye motoru ve yerel HTTP sunucusu kontrolleri otomatik yürütülür. GitHub Actions ayrıca Blender ve FFmpeg kurup kısa bir sahneyi gerçekten render eder; MP4'ün H.264 codec'ini ve dikey ölçülerini doğrular.

**Güvenlik notu:** FFmpeg ile MP4 dönüştürme yalnızca aynı cihazdan (localhost) gelen istekleri kabul eder. Uzak sunucuya kurulan sürümde dönüştürme uç noktası kapalıdır; tarayıcı destekliyorsa doğrudan WebM dışa aktarılır.
