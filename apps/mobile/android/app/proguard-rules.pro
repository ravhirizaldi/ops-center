# Room and WorkManager instantiate these classes by reflection.
-keep class androidx.work.impl.WorkDatabase_Impl {
    public <init>();
}
-keep class id.codifiedtech.opscenter.ReleaseCheck {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}
