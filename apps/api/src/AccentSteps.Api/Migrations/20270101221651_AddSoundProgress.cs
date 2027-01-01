using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace AccentSteps.Api.Migrations
{
    /// <inheritdoc />
    public partial class AddSoundProgress : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "SoundAssessments",
                columns: table => new
                {
                    UserId = table.Column<string>(type: "text", nullable: false),
                    TakeId = table.Column<Guid>(type: "uuid", nullable: false),
                    WordId = table.Column<string>(type: "text", nullable: false),
                    Phoneme = table.Column<string>(type: "text", nullable: false),
                    Passed = table.Column<bool>(type: "boolean", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SoundAssessments", x => new { x.UserId, x.TakeId, x.WordId, x.Phoneme });
                    table.ForeignKey(
                        name: "FK_SoundAssessments_WordAssessments_UserId_TakeId_WordId",
                        columns: x => new { x.UserId, x.TakeId, x.WordId },
                        principalTable: "WordAssessments",
                        principalColumns: new[] { "UserId", "TakeId", "WordId" },
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "SoundProgress",
                columns: table => new
                {
                    UserId = table.Column<string>(type: "text", nullable: false),
                    TargetLocale = table.Column<string>(type: "text", nullable: false),
                    Phoneme = table.Column<string>(type: "text", nullable: false),
                    LastMissedOn = table.Column<DateOnly>(type: "date", nullable: false),
                    MissedDays = table.Column<int>(type: "integer", nullable: false),
                    ReviewStage = table.Column<int>(type: "integer", nullable: false),
                    LastAssessedOn = table.Column<DateOnly>(type: "date", nullable: false),
                    LastAdvancedOn = table.Column<DateOnly>(type: "date", nullable: true),
                    NextReviewDate = table.Column<DateOnly>(type: "date", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_SoundProgress", x => new { x.UserId, x.TargetLocale, x.Phoneme });
                    table.CheckConstraint("CK_SoundProgress_MissedDays", "(\"MissedDays\" > 0 AND \"LastMissedOn\" <= \"LastAssessedOn\")");
                    table.CheckConstraint("CK_SoundProgress_ReviewSchedule", "(\"ReviewStage\" BETWEEN 0 AND 3 AND \"NextReviewDate\" IS NOT NULL AND \"NextReviewDate\" > \"LastAssessedOn\") OR (\"ReviewStage\" = 4 AND \"NextReviewDate\" IS NULL)");
                    table.ForeignKey(
                        name: "FK_SoundProgress_AspNetUsers_UserId",
                        column: x => x.UserId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_SoundAssessments_UserId_Phoneme",
                table: "SoundAssessments",
                columns: new[] { "UserId", "Phoneme" });

            migrationBuilder.CreateIndex(
                name: "IX_SoundProgress_UserId_TargetLocale_NextReviewDate",
                table: "SoundProgress",
                columns: new[] { "UserId", "TargetLocale", "NextReviewDate" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "SoundAssessments");

            migrationBuilder.DropTable(
                name: "SoundProgress");
        }
    }
}
