# ShortsForge v0.8.0 — Kurulum ve kullanım

## Telefonda bulut otomasyonunu kurma

Bilgisayar gerekmez. Video üretimi GitHub'ın bulut runner'ında çalışır; Android telefonundan GitHub uygulaması veya tarayıcı ile yönetebilirsin.

1. Önce bu geliştirme PR'ını ana dala al. Günlük zamanlama yalnızca deponun varsayılan dalında çalışır.
2. GitHub deposunda Settings → Secrets and variables → Actions bölümünü aç.
3. Şu üç Repository secret'ını ekle: YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, YOUTUBE_REFRESH_TOKEN. Değerleri kaynak koda, sohbete veya yorumlara yazma.
4. Google Cloud Console'da proje oluştur, YouTube Data API v3'ü etkinleştir ve kanal sahibinin Google hesabı için OAuth ayarla.
5. OAuth izinlerinde şu iki kapsamı kullan:
   - https://www.googleapis.com/auth/youtube.upload
   - https://www.googleapis.com/auth/youtube.readonly
   Çevrimdışı erişim (offline access) iste; böylece zamanlanmış işler için refresh token alırsın.
6. OAuth istemcisini Google OAuth Playground ile bağlarken kendi Client ID ve Client Secret değerlerini kullan. Redirect URI olarak https://developers.google.com/oauthplayground ekle. İzin verip refresh token'ı aldıktan sonra yalnızca YOUTUBE_REFRESH_TOKEN GitHub secret'ına kaydet.
7. GitHub → Actions → ShortsForge cloud production → Run workflow yolunu aç. İlk denemede dry_run seçeneğini işaretli bırak. İş bitince shortsforge-review artifact'inden MP4'ü indirip incele. Sadece inceleme çıktısı almak için dry_run kapalı, review_only açık çalıştır. İnceleme artifact'i 7 gün saklanır; onaylayıp yüklemek için bu süre içinde ilk çalıştırma numarasını approval_run_id alanına gir.
8. Onayladığın aynı videoyu yayınlamak için workflow'u yeniden çalıştır ve approval_run_id alanına ilk preview çalıştırmasının numarasını gir. Böylece aynı MP4 yeniden render edilmeden yüklenir. Yeni video üretmek için approval_run_id alanını boş bırak.

### OAuth ve YouTube kısıtlamaları

- Google Cloud'da External uygulama Testing durumundaysa YouTube kapsamları için alınan refresh token 7 gün sonra sona erer. Google ayrıca tek kişilik Personal audience türünü sunar: yalnızca projeyi oluşturan Google hesabının yetkilendirmesine izin verir ve daha sonra External/Internal türüne çevrilemez. Sadece kendi kanalını bağlayacaksan ve bu seçenek görünüyorsa Personal kullan. Aksi durumda External + Production durumuna geç ve istenen kapsamlar için gerekli doğrulamaları tamamla. Token iptal edilirse veya süresi dolarsa GitHub secret'ını yeni token ile değiştir.
- YouTube, 2 Kasım 2026 tarihinde doğrulanmamış API projelerinden yapılan yüklemelerin otomatik olarak private kalmasına ilişkin eski kuralı kaldırdı. ShortsForge yine de publishAt zamanlaması için videoyu private yükler; YouTube zamanı geldiğinde zamanlanmış yayını işler. Kanal, hesap, OAuth, kota ve güncel YouTube politikaları yayınlamayı etkileyebilir.
- OAuth erişim belirteçleri sadece GitHub Actions Secrets üzerinden okunur. Kod, video dosyası, workflow artifact ve metrics.json içine token yazılmaz.

## Bulut yayınlama nasıl çalışır?

- GitHub Actions her gün 17:00 UTC'de çalışacak şekilde ayarlanmıştır. Türkiye saatiyle 20:00'dir. YouTube videosu 20:15 Türkiye saatine zamanlanır.
- İlk testte dry-run sadece örnek MP4 üretir; yükleme yapmaz. review_only inceleme için MP4 üretir, YouTube'a yüklemez. Canlı otomasyon, YouTube secret'ları tanımlandıktan sonra dry_run kapalı çalıştırıldığında veya günlük zamanlama geldiğinde devreye girer.
- Sistem mystery, horror, friendship, betrayal türleri ile Türkçe/İngilizce kombinasyonlarını önce keşfeder; sonra YouTube'daki görüntülenme/gün oranlarına göre daha iyi sonuç veren kombinasyonları daha sık seçer.
- Yayın aralığını son sonuçlara göre 22–70 saat arasında değiştirir ve yedi günlük dönemde en fazla 5 video sınırı uygular. Bu bir izlenme/gelir garantisi değildir.
- automation/metrics.json yalnızca öğrenme için gereken özet verileri tutar. Video kimlikleri hash'lenir; video başlığı, özel video bağlantısı veya OAuth bilgileri kaydedilmez. Repo public olduğu için özet görüntülenme ve tür/dil performansı da public olur.
- Günlük schedule yalnızca varsayılan dalda çalışır. Public depolarda 60 gün boyunca depo etkinliği olmazsa GitHub zamanlanmış workflow'u devre dışı bırakabilir; Actions sekmesini ara sıra kontrol et.

### Ücretsiz kullanım sınırları

- Workflow public depoda standart GitHub-hosted runner kullanır; bu runner kullanımı ücretsizdir. Her iş 60 dakika ile sınırlıdır ve kuyruk/servis politikaları olabilir; 7/24 açık sunucu değildir. GitHub Free planında 500 MB artifact ve repo başına 10 GB Actions cache alanı bulunur. Videolar 7 gün sonra silinir; Qwen3 modeli ilk çalıştırmada cache'e yaklaşık 1,83 GB ekler.
- Qwen3-1.7B Q8_0 (yaklaşık 1,83 GB) özgün Türkçe/İngilizce senaryoyu runner CPU'sunda üretir; model indirmesi SHA-256 ile doğrulanır. Piper, Türkçe/İngilizce sinir ağı tabanlı seslendirmeyi yapar. Blender/FFmpeg 3D sahneleri videoya dönüştürür. Model dosyaları çalışma sırasında indirilir ve Git deposuna eklenmez.
- YouTube API erişimi Google kota, OAuth ve denetim koşullarına tabidir.
- Bulut runner'ında Qwen3 yerel modeliyle özgün senaryo taslağı oluşturulur; JSON yapısı, sahne sayısı ve metin uzunlukları doğrulanır. Model çıktısı bozuksa üretim hata verir; teşhis için SHORTSFORGE_TEMPLATE_ONLY=true ile şablon modunu kullanabilirsin. Görseller diffusion resmi değil procedural Blender/Three.js 3D sahneleridir; anlatım Piper neural TTS sentetik sestir. Video açıklamasında sentetik ses ve üretim yöntemi belirtilir.

## Yerel bulut üretim hattını bilgisayarda denemek

Linux bilgisayarda yerel dry-run için Node.js, Python, Blender, FFmpeg ve Piper gerekir. Qwen3 metin modeli ilk çalıştırmada yaklaşık 1,12 GB indirilir.

~~~bash
python -m pip install piper-tts
python -m pip install llama-cpp-python --extra-index-url https://abetlen.github.io/llama-cpp-python/whl/cpu
python tools/shorts_pipeline.py --dry-run
~~~

Qwen ve ses dosyaları .cache/ altında tutulur; dist/ altında MP4 ve proje JSON'u oluşur. Dry-run YouTube'a bağlanmaz. Şablon ile sorun giderme için SHORTSFORGE_TEMPLATE_ONLY=true ayarlanabilir.

## Bilgisayarda yerel tarayıcı stüdyosu

1. ZIP dosyasını çıkar.
2. Python 3 yüklü olduğundan emin ol.
3. Klasör içinde terminal aç ve python3 server.py komutunu çalıştır. Windows'ta python server.py de kullanılabilir.
4. Tarayıcıda http://localhost:8000 adresini aç.
5. Hikâye türü, süre ve hikâye dilini (English / Türkçe) seç. Generate story ile sahneleri oluştur.
6. Review first modunda metinleri düzenle; Auto modunda hikâye oluşturulunca tarayıcı render işlemi otomatik başlar. Önizlemeyi oynat, gerekirse sahne ekle/sil ve Generate video ile videoyu dışa aktar.

## Ücretsiz Blender dışa aktarımı

1. Hikâyeni oluşturup sahneleri düzenle.
2. Export Blender project düğmesine bas. Blender render işlemini çalıştırmak için Blender 3.6+ ve FFmpeg gerekir.
3. İndirilen Python dosyasını Blender 3.6+ ve FFmpeg kurulu bilgisayara aktar. ffmpeg komutunun PATH içinde olduğundan emin ol.
4. Terminalden blender -b --python dosya-adi.py komutunu çalıştır. Blender, temalı sahneleri ve hareketli kamera çekimlerini oluşturur; PNG kareleri H.264 MP4'e dönüştürür ve .blend proje dosyasını kaydeder.
5. Bu yerel aktarım kendiliğinden bulut GPU sağlamaz.

## Ücretsiz Kaggle render aktarımı

1. Hikâyeni oluşturup sahneleri düzenle.
2. Export Kaggle notebook düğmesine bas. Cihazına .ipynb dosyası iner.
3. Kaggle hesabında Notebooks bölümünden yeni notebook açıp File → Import Notebook ile dosyayı içe aktar. Internet seçeneğini etkinleştir; GPU hesabında sunuluyorsa aç.
4. Hücreleri sırayla çalıştır. Blender ve FFmpeg kurulur, ardından sahne MP4 olarak render edilir.
5. İşlem tamamlandığında shortsforge-render.mp4 dosyasını notebook Output/Files bölümünden indir.

Önemli: Kaggle notebook aktarımı Kaggle'a otomatik yükleme veya otomatik çalıştırma yapmaz. İçe aktarma ve çalıştırma manuel adımlardır. Kaggle oturum süresi, GPU uygunluğu ve kota sınırları değişebilir; sınırsız bulut GPU garantisi yoktur.

## Video ve yerel kütüphane

- Yerel tarayıcıda render edilen video cihaza indirilir. Depolama izni ve alanı yeterliyse My Videos bölümünde IndexedDB içine de kaydedilir.
- Tarayıcı depolama alanı sınırlıdır. Alan doluysa video indirme yine yapılır ancak tekrar indirilebilir kütüphane kopyası saklanamayabilir.
- Clear history, taslağı ve yerel video kütüphanesini temizler; İndirilenler klasöründeki dosyaları silmez.

## Testler ve güvenlik

Node.js ve Python kuruluysa npm test komutunu çalıştır. Hikâye motoru, adaptive yayın planlayıcısı ve yerel HTTP sunucusu kontrolleri yürütülür. GitHub Actions ayrıca Blender/FFmpeg ile gerçek dikey MP4 smoke test'i çalıştırır.

FFmpeg ile yerel MP4 dönüştürme yalnızca aynı cihazdan (localhost) gelen istekleri kabul eder. Uzak sunucuya kurulan sürümde dönüştürme uç noktası kapalıdır; tarayıcı destekliyorsa doğrudan WebM dışa aktarılır.
